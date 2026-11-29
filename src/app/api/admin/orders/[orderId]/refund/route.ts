import { notifyRefundDecision } from '@/lib/notifications'
import prisma from '@/lib/prisma'
import { adminId } from '@/lib/require-admin'
import { getErrorResponse } from '@/lib/utils'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

const refundDecisionSchema = z.discriminatedUnion('action', [
   z.object({
      action: z.literal('complete'),
      manualConfirmation: z.literal(true),
      note: z.string().trim().min(3).max(500),
   }),
   z.object({
      action: z.literal('deny'),
      note: z.string().trim().min(3).max(500),
   }),
])

type RouteContext = Readonly<{ params: Promise<{ orderId: string }> }>

export async function PATCH(req: Request, { params }: RouteContext) {
   if (!adminId(req)) {
      return getErrorResponse(401, 'UNAUTHORIZED')
   }

   const { orderId } = await params

   try {
      const decision = refundDecisionSchema.parse(await req.json())
      const existing = await prisma.order.findUnique({
         where: { id: orderId },
         select: {
            id: true,
            number: true,
            status: true,
            isPaid: true,
            userId: true,
            user: { select: { email: true } },
            refund: {
               select: {
                  id: true,
                  amount: true,
                  reason: true,
               },
            },
         },
      })

      if (!existing?.refund) {
         return getErrorResponse(404, 'REFUND NOT FOUND')
      }

      if (!existing.isPaid || existing.status !== 'RefundProcessing') {
         return getErrorResponse(409, 'INVALID REFUND STATE')
      }

      const nextStatus =
         decision.action === 'complete' ? 'RefundCompleted' : 'Denied'
      const auditTag = decision.action === 'complete' ? 'COMPLETED' : 'DENIED'
      const existingRefund = existing.refund

      const updatedRefund = await prisma.$transaction(async (tx) => {
         const updated = await tx.order.updateMany({
            where: {
               id: orderId,
               isPaid: true,
               status: 'RefundProcessing',
            },
            data: { status: nextStatus },
         })
         if (updated.count !== 1) {
            throw new Error('REFUND_STATE_CONFLICT')
         }

         return tx.refund.update({
            where: { id: existingRefund.id },
            data: {
               reason: `${existingRefund.reason} | [${auditTag}] ${decision.note}`,
            },
            select: {
               id: true,
               orderId: true,
               amount: true,
               reason: true,
               updatedAt: true,
            },
         })
      })

      /* The customer is told in writing. Deliberately after the commit and
         non-blocking: a mail outage must not undo an operator's decision. */
      await notifyRefundDecision({
         email: existing.user.email,
         orderNumber: existing.number,
         amount: updatedRefund.amount,
         approved: decision.action === 'complete',
         context: {
            orderId,
            orderNumber: existing.number,
            userId: existing.userId,
         },
      })

      return NextResponse.json({
         orderId,
         status: nextStatus,
         refund: updatedRefund,
      })
   } catch (error) {
      if (error instanceof ZodError) {
         return getErrorResponse(400, 'INVALID REFUND DECISION', error)
      }
      if (error instanceof Error && error.message === 'REFUND_STATE_CONFLICT') {
         return getErrorResponse(409, 'REFUND STATE CONFLICT')
      }
      console.error('[ADMIN_ORDER_REFUND_PATCH]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

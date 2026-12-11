import { recordAudit } from '@/lib/audit'
import { forbidden, requirePermission } from '@/lib/require-permission'
import { notifyRefundDecision } from '@/lib/notifications'
import prisma from '@/lib/prisma'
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
   const admin = await requirePermission(req, 'orders', 'write')
   if (!admin) return forbidden()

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
            discountCodeId: true,
            user: { select: { email: true } },
            orderItems: {
               select: { productId: true, variantId: true, count: true },
            },
            refund: {
               select: {
                  id: true,
                  amount: true,
                  reason: true,
                  previousStatus: true,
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

      /* A denied refund returns the order to the fulfilment state it came from.
         `Denied` is terminal: `getNextOrderStatuses` has no path out of it, so a
         shipped or delivered order denied a refund could never be delivered or
         completed again. Rows created before `previousStatus` existed fall back
         to `Processing`, the only status a refund can be requested from that is
         still forward-movable when nothing better is known. */
      const restoredStatus = existing.refund.previousStatus ?? 'Processing'
      const nextStatus =
         decision.action === 'complete' ? 'RefundCompleted' : restoredStatus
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

         /* A completed refund reverses the sale, so the stock the checkout
            reserved — and the coupon redemption it consumed — are handed back,
            exactly like a released pending order. Denying a refund changes
            nothing physical, so nothing is returned. */
         if (decision.action === 'complete') {
            for (const item of existing.orderItems) {
               if (item.variantId) {
                  /* Variant sales return VARIANT stock; `updateMany` so a
                     since-deleted variant cannot fail the refund. */
                  await tx.productVariant.updateMany({
                     where: { id: item.variantId },
                     data: { stock: { increment: item.count } },
                  })
                  continue
               }
               await tx.product.update({
                  where: { id: item.productId },
                  data: { stock: { increment: item.count } },
               })
            }

            if (existing.discountCodeId) {
               await tx.discountCode.update({
                  where: { id: existing.discountCodeId },
                  data: { stock: { increment: 1 } },
               })
            }
         }

         const refund = await tx.refund.update({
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

         /* The decision moves money out of the store, so it is recorded in the
            same transaction that moves it. `note` is the operator's own words
            and is the part an investigation needs most. */
         await recordAudit(tx, {
            actorId: admin.id,
            actorRole: 'admin',
            action:
               decision.action === 'complete'
                  ? 'REFUND_COMPLETE'
                  : 'REFUND_DENY',
            entityType: 'Refund',
            entityId: refund.id,
            changes: { status: { from: existing.status, to: nextStatus } },
            metadata: {
               orderId,
               orderNumber: existing.number,
               amount: refund.amount,
               note: decision.note,
            },
         })

         return refund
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

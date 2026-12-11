import { recordAudit } from '@/lib/audit'
import { requirePermission, forbidden } from '@/lib/require-permission'
import { notifyOrderShipped } from '@/lib/notifications'
import { ORDER_STATUSES, canTransitionOrderStatus } from '@/lib/order-status'
import prisma from '@/lib/prisma'
import { getErrorResponse } from '@/lib/utils'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

const orderPatch = z
   .object({
      status: z.enum(ORDER_STATUSES),
      shippingTrackingNumber: z
         .string()
         .trim()
         .max(100)
         .nullable()
         .transform((value) => (value === '' ? null : value)),
   })
   .partial()
   .refine((value) => Object.keys(value).length > 0, {
      message: 'At least one field is required',
   })

type RouteContext = Readonly<{ params: Promise<{ orderId: string }> }>

export async function GET(req: Request, { params }: RouteContext) {
   if (!(await requirePermission(req, 'orders', 'read'))) return forbidden()

   const { orderId } = await params

   try {
      const order = await prisma.order.findUnique({
         where: { id: orderId },
         include: {
            orderItems: { include: { product: true } },
            payments: true,
            refund: true,
            user: {
               select: { id: true, name: true, email: true, phone: true },
            },
         },
      })

      if (!order) return getErrorResponse(404, 'ORDER NOT FOUND')

      return NextResponse.json(order)
   } catch (error) {
      console.error('[ADMIN_ORDER_GET]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

type OrderFulfilmentPatch = z.infer<typeof orderPatch>

interface ExistingOrderState {
   status: string
   isPaid: boolean
   shippingTrackingNumber: string | null
}

function validateOrderFulfilmentPatch(
   existing: ExistingOrderState,
   data: OrderFulfilmentPatch
): NextResponse | null {
   if (data.status && data.status !== existing.status) {
      if (!canTransitionOrderStatus(existing.status, data.status)) {
         return getErrorResponse(409, 'INVALID ORDER STATUS TRANSITION')
      }

      /* Payment state is written only by the verified gateway lifecycle. */
      if (!existing.isPaid) {
         return getErrorResponse(409, 'ORDER NOT PAID')
      }
   }

   const targetStatus = data.status ?? existing.status
   const trackingNumber =
      data.shippingTrackingNumber === undefined
         ? existing.shippingTrackingNumber
         : data.shippingTrackingNumber
   if (
      (targetStatus === 'Shipped' || targetStatus === 'Delivered') &&
      !trackingNumber
   ) {
      return getErrorResponse(400, 'TRACKING NUMBER REQUIRED')
   }

   return null
}

/**
 * Tell the customer their parcel is on its way.
 *
 * The email is a courtesy, not part of the state change: the transition is
 * already committed by the time this runs, and a mail failure must never turn a
 * successful fulfilment into an error the operator has to retry (the status is
 * no longer `Processing`, so a retry would be rejected for the wrong reason).
 */
async function sendShippingNotification(orderId: string) {
   try {
      const order = await prisma.order.findUnique({
         where: { id: orderId },
         select: {
            number: true,
            shippingTrackingNumber: true,
            user: { select: { email: true } },
         },
      })
      if (!order) return

      await notifyOrderShipped({
         email: order.user.email,
         orderNumber: order.number,
         trackingNumber: order.shippingTrackingNumber,
         context: { orderId, orderNumber: order.number },
      })
   } catch (error) {
      console.error('[ADMIN_ORDER_SHIPPED_NOTIFY]', error)
   }
}

export async function PATCH(req: Request, { params }: RouteContext) {
   const admin = await requirePermission(req, 'orders', 'write')
   if (!admin) return forbidden()

   const { orderId } = await params

   try {
      const data = orderPatch.parse(await req.json())
      const existing = await prisma.order.findUnique({
         where: { id: orderId },
         select: {
            id: true,
            status: true,
            isPaid: true,
            shippingTrackingNumber: true,
         },
      })

      if (!existing) return getErrorResponse(404, 'ORDER NOT FOUND')

      const validationError = validateOrderFulfilmentPatch(existing, data)
      if (validationError) return validationError

      if (data.status && data.status !== existing.status) {
         /* Compare-and-set prevents two admins from advancing the same order
            from a stale page at the same time. The audit entry is inside the
            same transaction, so a status change cannot commit without one —
            and a lost race (count 0) rolls the entry back with it. */
         const applied = await prisma.$transaction(async (tx) => {
            const result = await tx.order.updateMany({
               where: {
                  id: orderId,
                  status: existing.status,
                  isPaid: true,
                  shippingTrackingNumber: existing.shippingTrackingNumber,
               },
               data: {
                  ...data,
                  ...(data.status === 'Delivered' ? { isCompleted: true } : {}),
               },
            })

            /* A lost compare-and-set changes nothing, so nothing is recorded
               and the caller answers 409 from the false return. */
            if (result.count !== 1) return false

            await recordAudit(tx, {
               actorId: admin.id,
               actorRole: 'admin',
               action: 'ORDER_STATUS_CHANGE',
               entityType: 'Order',
               entityId: orderId,
               changes: {
                  status: { from: existing.status, to: data.status },
                  ...(data.shippingTrackingNumber === undefined
                     ? {}
                     : {
                          shippingTrackingNumber: {
                             from: existing.shippingTrackingNumber,
                             to: data.shippingTrackingNumber,
                          },
                       }),
               },
            })

            return true
         })

         if (!applied) {
            return getErrorResponse(409, 'ORDER STATE CONFLICT')
         }

         /* Only the transition *into* `Shipped` mails the customer; a later
            correction of the tracking number must not send a second copy. */
         if (data.status === 'Shipped') await sendShippingNotification(orderId)

         const order = await prisma.order.findUnique({ where: { id: orderId } })
         return NextResponse.json(order)
      }

      /* A tracking-number correction with no status change: same rule, the
         record commits with the write. */
      const order = await prisma.$transaction(async (tx) => {
         const saved = await tx.order.update({
            where: { id: orderId },
            data,
         })
         await recordAudit(tx, {
            actorId: admin.id,
            actorRole: 'admin',
            action: 'ORDER_UPDATE',
            entityType: 'Order',
            entityId: orderId,
            changes: {
               shippingTrackingNumber: {
                  from: existing.shippingTrackingNumber,
                  to: saved.shippingTrackingNumber,
               },
            },
         })
         return saved
      })

      return NextResponse.json(order)
   } catch (error) {
      if (error instanceof ZodError) {
         return getErrorResponse(400, 'INVALID ORDER', error)
      }

      console.error('[ADMIN_ORDER_PATCH]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

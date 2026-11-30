import { notifyOrderPaid } from '@/lib/notifications'
import prisma from '@/lib/prisma'

/**
 * Persian confirmation for a paid order.
 *
 * The address row carries the mobile to text; the account email is used only
 * when it exists and was verified. A phone-only account simply has no email,
 * which is a normal state, not an error.
 *
 * Shared by the gateway callback and the reconciliation sweep so a payment that
 * is settled late — because the customer never came back — produces exactly the
 * same confirmation as one that is settled on time.
 */
export async function sendPaidOrderNotification(orderId: string) {
   try {
      const order = await prisma.order.findUnique({
         where: { id: orderId },
         select: {
            number: true,
            payable: true,
            userId: true,
            address: { select: { phone: true } },
            user: { select: { email: true, isEmailVerified: true } },
         },
      })
      if (!order) return

      await notifyOrderPaid({
         mobile: order.address?.phone,
         email: order.user.email,
         emailVerified: order.user.isEmailVerified,
         orderNumber: order.number,
         payable: order.payable,
         context: {
            orderId,
            orderNumber: order.number,
            userId: order.userId,
         },
      })
   } catch (error) {
      /* A lookup failure must not turn a captured payment into an error page:
         the redirect to the success state is what the customer needs to see. */
      console.error('[TABAPAY_NOTIFY]', error)
   }
}

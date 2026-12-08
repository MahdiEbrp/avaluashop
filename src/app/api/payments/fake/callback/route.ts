import { isTomanAmount, tomanToRial } from '@/lib/money'
import {
   completePendingOrder,
   releasePendingOrder,
} from '@/lib/payments/order-lifecycle'
import { sendPaidOrderNotification } from '@/lib/payments/paid-notification'
import { resolvePaymentAdapter } from '@/lib/providers/payment'
import prisma from '@/lib/prisma'
import { resolveSiteUrl } from '@/lib/site-url'
import { NextResponse } from 'next/server'

/**
 * The fake gateway's callback, mirroring TabaPay's.
 *
 * Kept as a separate route rather than branching inside the TabaPay one: that
 * route is written around the gateway's token semantics and its `POST` init is
 * the only place allowed to reserve. Here the reservation already exists, so all
 * this route does is decide — and the decision is deliberately made by the same
 * helpers the live callback uses, so the settlement path is genuinely exercised
 * rather than reimplemented for the test double.
 *
 * `outcome` is the customer's choice on the fake page. Anything other than
 * `success` releases the reservation; that is what a cancelled payment must do.
 */
function checkoutRedirect(
   result: 'success' | 'failed' | 'pending',
   orderId?: string
) {
   const redirectUrl = new URL(`/checkout?payment=${result}`, resolveSiteUrl())
   if (orderId) redirectUrl.searchParams.set('orderId', orderId)

   return NextResponse.redirect(redirectUrl, { status: 303 })
}

export async function GET(request: Request) {
   const url = new URL(request.url)
   const token = url.searchParams.get('token')
   const outcome = url.searchParams.get('outcome')

   if (!token || token.length > 128) return checkoutRedirect('failed')

   let pendingOrderId: string | undefined

   try {
      /* The fake must still be the active adapter: a page left open in a tab
         after an operator switched to the live gateway must not be able to
         settle an order. */
      const resolved = await resolvePaymentAdapter()
      if (resolved?.adapter.code !== 'fake') return checkoutRedirect('failed')

      const payment = await prisma.payment.findUnique({
         where: { refId: token },
         include: { order: true },
      })

      if (!payment) return checkoutRedirect('failed')
      pendingOrderId = payment.orderId

      if (payment.status === 'Paid' && payment.isSuccessful) {
         return checkoutRedirect('success', payment.orderId)
      }
      if (payment.status !== 'Processing') {
         return checkoutRedirect('failed', payment.orderId)
      }

      if (!isTomanAmount(payment.payable)) {
         return checkoutRedirect('pending', payment.orderId)
      }

      const verified = await resolved.adapter.verify({
         token,
         amountRial: tomanToRial(payment.payable),
      })

      if (!verified || outcome !== 'success') {
         await releasePendingOrder(payment.orderId, payment.id)

         return checkoutRedirect('failed', payment.orderId)
      }

      const settled = await completePendingOrder(payment.orderId, payment.id)

      /* Only the request that actually moved the order sends the confirmation,
         for the same reason the live callback guards it: a retry would notify
         the customer twice. */
      if (settled) {
         await sendPaidOrderNotification(payment.orderId)
      }

      return checkoutRedirect('success', payment.orderId)
   } catch (error) {
      console.error('[FAKE_CALLBACK]', error)
      /* An unknown outcome is never treated as failure: releasing on a transient
         error would give away stock the customer may have paid for. */
      return checkoutRedirect('pending', pendingOrderId)
   }
}

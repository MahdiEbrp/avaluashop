import { isTomanAmount, tomanToRial } from '@/lib/money'
import {
   completePendingOrder,
   releasePendingOrder,
} from '@/lib/payments/order-lifecycle'
import { sendPaidOrderNotification } from '@/lib/payments/paid-notification'
import { verifyTabapayPayment } from '@/lib/payments/tabapay'
import prisma from '@/lib/prisma'
import { resolveSiteUrl } from '@/lib/site-url'
import { NextResponse } from 'next/server'

function checkoutRedirect(
   result: 'success' | 'failed' | 'pending',
   orderId?: string
) {
   const redirectUrl = new URL(`/checkout?payment=${result}`, resolveSiteUrl())
   if (orderId) redirectUrl.searchParams.set('orderId', orderId)
   return NextResponse.redirect(redirectUrl, { status: 303 })
}

async function isSettledPayment(paymentId: string, orderId: string) {
   try {
      const current = await prisma.payment.findUnique({
         where: { id: paymentId },
         select: { orderId: true, status: true, isSuccessful: true },
      })
      return (
         current?.orderId === orderId &&
         current.status === 'Paid' &&
         current.isSuccessful
      )
   } catch (readError) {
      console.error('[TABAPAY_CALLBACK_RECHECK]', readError)
      return false
   }
}

export async function GET(request: Request) {
   const url = new URL(request.url)
   const token = url.searchParams.get('token')
   let pendingOrderId: string | undefined
   let pendingPaymentId: string | undefined

   if (!token || token.length > 128) {
      return checkoutRedirect('failed')
   }

   try {
      const payment = await prisma.payment.findUnique({
         where: { refId: token },
         include: { order: true },
      })

      if (!payment) return checkoutRedirect('failed')
      pendingOrderId = payment.orderId
      pendingPaymentId = payment.id
      if (payment.status === 'Paid' && payment.isSuccessful) {
         return checkoutRedirect('success', payment.orderId)
      }
      if (payment.status !== 'Processing') {
         return checkoutRedirect('failed', payment.orderId)
      }

      /* An unrepresentable amount cannot be verified against the gateway, and
         guessing would risk confirming the wrong payment. Treat it like any
         other unknown provider outcome. */
      if (!isTomanAmount(payment.payable)) {
         return checkoutRedirect('pending', payment.orderId)
      }
      const amountRial = tomanToRial(payment.payable)
      const verified = await verifyTabapayPayment({ token, amountRial })

      if (!verified) {
         await releasePendingOrder(payment.orderId, payment.id)
         return checkoutRedirect('failed', payment.orderId)
      }

      const settled = await completePendingOrder(payment.orderId, payment.id)

      /* Only the request that actually moved the order out of
         `PendingPayment` sends the confirmation: a provider retry would
         otherwise notify the customer twice. A notification failure is logged
         but must not turn a captured payment into an error page. */
      if (settled) {
         await sendPaidOrderNotification(payment.orderId)
      }

      return checkoutRedirect('success', payment.orderId)
   } catch (error) {
      if (
         error instanceof Error &&
         error.message === 'PAYMENT_STATE_CONFLICT' &&
         pendingPaymentId &&
         pendingOrderId &&
         (await isSettledPayment(pendingPaymentId, pendingOrderId))
      ) {
         return checkoutRedirect('success', pendingOrderId)
      }
      console.error('[TABAPAY_CALLBACK]', error)
      // Unknown provider outcomes are never treated as payment failure.
      return checkoutRedirect('pending', pendingOrderId)
   }
}

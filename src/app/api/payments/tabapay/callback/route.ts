import {
   completePendingOrder,
   releasePendingOrder,
} from '@/lib/payments/order-lifecycle'
import { isTomanAmount, tomanToRial } from '@/lib/money'
import { notifyOrderPaid } from '@/lib/notifications'
import { verifyTabapayPayment } from '@/lib/payments/tabapay'
import prisma from '@/lib/prisma'
import { resolveSiteUrl } from '@/lib/site-url'
import { NextResponse } from 'next/server'

function checkoutRedirect(
   result: 'success' | 'failed' | 'pending',
   orderId?: string
) {
   const redirectUrl = new URL(
      `/checkout?payment=${result}`,
      resolveSiteUrl()
   )
   if (orderId) redirectUrl.searchParams.set('orderId', orderId)
   return NextResponse.redirect(redirectUrl, { status: 303 })
}

/**
 * Persian confirmation for a paid order.
 *
 * The address row carries the mobile to text; the account email is used only
 * when it exists and was verified. A phone-only account simply has no email,
 * which is a normal state, not an error.
 */
async function notifyPaidOrder(orderId: string) {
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

export async function GET(request: Request) {
   const url = new URL(request.url)
   const token = url.searchParams.get('token')
   let pendingOrderId: string | undefined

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
         await notifyPaidOrder(payment.orderId)
      }

      return checkoutRedirect('success', payment.orderId)
   } catch (error) {
      console.error('[TABAPAY_CALLBACK]', error)
      // Unknown provider outcomes are never treated as payment failure.
      return checkoutRedirect('pending', pendingOrderId)
   }
}

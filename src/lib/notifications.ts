import { sendMail } from '@/lib/mail'
import { sendTransactionalSMS } from '@/lib/sms'
import messages from '@/message/fa.json'
import { createTranslator } from 'next-intl'

/**
 * Delivery of customer notifications, with the failures recorded in a shape a
 * log search can actually use.
 *
 * Before this module every call site did
 * `await sendMail(...).catch(error => console.error('[OTP_EMAIL_DELIVERY]', error))`:
 * a bare error object with no order number, no recipient and no channel, which
 * is unusable once the log has more than a handful of lines. It also meant an
 * order-lifecycle message could never fail in a way anybody noticed.
 *
 * Every attempt therefore emits one structured JSON line:
 *   `{"event":"notification_failed","channel":"sms","template":"order_paid",…}`
 * Point the platform log drain at `notification_failed` and it becomes an alert.
 */

export type NotificationChannel = 'sms' | 'email'

export interface NotificationFailure {
   event: 'notification_failed'
   channel: NotificationChannel
   template: string
   /** Never the OTP itself: a code in a log is a leaked code. */
   recipient: string
   retryable: boolean
   errorCode: string
   at: string
}

export interface NotificationContext {
   /** Correlates the log line with the order / payment it belongs to. */
   orderId?: string
   orderNumber?: number
   userId?: string
}

const faT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'notifications',
})

/** Anything that must not end up in a log: a code or a full phone number. */
export function redactRecipient(channel: NotificationChannel, value: string) {
   if (channel === 'email') {
      const [local, domain] = value.split('@')
      if (!domain) return '***'
      const visible = local.slice(0, 1)
      return `${visible}***@${domain}`
   }

   /* Keep the last four digits: enough for an operator to identify the
      recipient on request, not enough to be a usable phone number. */
   return value.length > 4 ? `***${value.slice(-4)}` : '***'
}

function errorCodeOf(error: unknown): string {
   if (error instanceof Error && error.message) {
      /* `SMS_DELIVERY_FAILED:429` style codes are already safe strings. */
      return error.message.slice(0, 120)
   }
   return 'UNKNOWN_ERROR'
}

/**
 * Network/5xx failures are worth retrying or at least flagging as transient;
 * a missing API key or an unverified SMTP account is a configuration bug that
 * must be escalated, not retried.
 */
function isRetryable(channel: NotificationChannel, error: unknown) {
   const code = errorCodeOf(error)
   if (
      code.includes('NOT_CONFIGURED') ||
      code.includes('CREDENTIALS_NOT_CONFIGURED')
   ) {
      return false
   }
   /* 5xx from the SMS gateway or SMTP is transient; a 4xx means the request
      itself is wrong (bad template, unverified sender) and a retry cannot fix
      it. */
   if (code.startsWith('SMS_DELIVERY_FAILED:5')) return true
   if (code.startsWith('SMS_DELIVERY_FAILED:4')) return false
   if (channel === 'email') {
      return !(code.startsWith('MAIL_SMTP_') && code.includes('INVALID'))
   }

   return true
}

/**
 * Record a failed delivery. Returns the structured entry so a caller (or a
 * test) can assert on it without parsing stdout.
 */
export function reportNotificationFailure(
   channel: NotificationChannel,
   template: string,
   recipient: string,
   error: unknown,
   context: NotificationContext = {}
): NotificationFailure {
   const failure: NotificationFailure = {
      event: 'notification_failed',
      channel,
      template,
      recipient: redactRecipient(channel, recipient),
      retryable: isRetryable(channel, error),
      errorCode: errorCodeOf(error),
      at: new Date().toISOString(),
   }

   console.error(JSON.stringify({ ...failure, ...context, severity: 'error' }))

   return failure
}

/**
 * Send and swallow, but never silently.
 *
 * A notification failure must not roll back the business event that triggered
 * it (the payment is still captured, the order still exists), so the promise
 * always resolves — with the outcome, which the caller may log or ignore.
 */
export async function deliverNotification(input: {
   channel: NotificationChannel
   template: string
   recipient: string
   context?: NotificationContext
   send: () => Promise<unknown>
}): Promise<{ delivered: boolean; failure?: NotificationFailure }> {
   try {
      await input.send()
      return { delivered: true }
   } catch (error) {
      return {
         delivered: false,
         failure: reportNotificationFailure(
            input.channel,
            input.template,
            input.recipient,
            error,
            input.context
         ),
      }
   }
}

/**
 * Persian confirmation for a paid order, over every channel the customer has.
 *
 * Returns both outcomes instead of throwing: the payment is already captured,
 * so a failed SMS or email must be logged and forgotten, never surfaced as a
 * checkout error.
 */
export async function notifyOrderPaid(input: {
   mobile: string | null | undefined
   email: string | null | undefined
   emailVerified?: boolean
   orderNumber: number
   payable: number
   context?: NotificationContext
}) {
   const amount = new Intl.NumberFormat('fa-IR').format(input.payable)

   /* Captured in a `const`: TypeScript does not carry the truthiness narrowing of
      `input.mobile` into a closure that runs later, and `send` is exactly that. */
   const mobile = input.mobile

   const sms = mobile
      ? await deliverNotification({
           channel: 'sms',
           template: 'order_paid',
           recipient: mobile,
           context: input.context,
           send: () =>
              sendTransactionalSMS({
                 Mobile: mobile,
                 TemplateId: 100_002,
                 Parameters: [
                    { name: 'OrderNumber', value: String(input.orderNumber) },
                    { name: 'Amount', value: amount },
                 ],
              }),
        })
      : null

   const emailResult = await notifyOrderPaidEmail({
      email: input.email,
      emailVerified: input.emailVerified,
      orderNumber: input.orderNumber,
      amount,
      context: input.context,
   })

   return { sms, email: emailResult }
}

async function notifyOrderPaidEmail(input: {
   email: string | null | undefined
   emailVerified?: boolean
   orderNumber: number
   amount: string
   context?: NotificationContext
}) {
   if (!input.email || input.emailVerified === false) return null

   /* Narrowed for the deferred `send` closure below. */
   const email = input.email

   return deliverNotification({
      channel: 'email',
      template: 'order_paid',
      recipient: email,
      context: input.context,
      send: () =>
         sendMail({
            name: faT('brandName'),
            to: email,
            subject: faT('orderPaidSubject', {
               orderNumber: String(input.orderNumber),
            }),
            html: `<div dir="rtl" style="font-family:sans-serif;line-height:1.9">${faT(
               'orderPaidBody',
               { orderNumber: String(input.orderNumber), amount: input.amount }
            )}</div>`,
         }),
   })
}

/** Persian email confirming a refund decision, so the customer has it in writing. */
export async function notifyRefundDecision(input: {
   email: string | null | undefined
   orderNumber: number
   amount: number
   approved: boolean
   context?: NotificationContext
}) {
   if (!input.email)
      return { delivered: false as const, skipped: true as const }

   /* Narrowed for the deferred `send` closure below. */
   const email = input.email

   const amount = new Intl.NumberFormat('fa-IR').format(input.amount)
   const subject = faT(
      input.approved ? 'refundApprovedSubject' : 'refundDeniedSubject',
      { orderNumber: String(input.orderNumber) }
   )
   const body = faT(
      input.approved ? 'refundApprovedBody' : 'refundDeniedBody',
      { orderNumber: String(input.orderNumber), amount }
   )

   return deliverNotification({
      channel: 'email',
      template: input.approved ? 'refund_approved' : 'refund_denied',
      recipient: email,
      context: input.context,
      send: () =>
         sendMail({
            name: faT('brandName'),
            to: email,
            subject,
            html: `<div dir="rtl" style="font-family:sans-serif;line-height:1.9">${body}</div>`,
         }),
   })
}

/** Persian acknowledgement that a refund request was received. */
export async function notifyRefundReceived(input: {
   email: string | null | undefined
   orderNumber: number
   amount: number
   context?: NotificationContext
}) {
   if (!input.email)
      return { delivered: false as const, skipped: true as const }

   /* Narrowed for the deferred `send` closure below. */
   const email = input.email

   const amount = new Intl.NumberFormat('fa-IR').format(input.amount)

   return deliverNotification({
      channel: 'email',
      template: 'refund_received',
      recipient: email,
      context: input.context,
      send: () =>
         sendMail({
            name: faT('brandName'),
            to: email,
            subject: faT('refundReceivedSubject', {
               orderNumber: String(input.orderNumber),
            }),
            html: `<div dir="rtl" style="font-family:sans-serif;line-height:1.9">${faT(
               'refundReceivedBody',
               { orderNumber: String(input.orderNumber), amount }
            )}</div>`,
         }),
   })
}

/** Persian email for a shipped order, including the tracking number. */
export async function notifyOrderShipped(input: {
   email: string | null | undefined
   orderNumber: number
   trackingNumber: string | null
   context?: NotificationContext
}) {
   if (!input.email)
      return { delivered: false as const, skipped: true as const }

   /* Narrowed for the deferred `send` closure below. */
   const email = input.email

   return deliverNotification({
      channel: 'email',
      template: 'order_shipped',
      recipient: email,
      context: input.context,
      send: () =>
         sendMail({
            name: faT('brandName'),
            to: email,
            subject: faT('orderShippedSubject', {
               orderNumber: String(input.orderNumber),
            }),
            html: `<div dir="rtl" style="font-family:sans-serif;line-height:1.9">${faT(
               'orderShippedBody',
               {
                  orderNumber: String(input.orderNumber),
                  tracking: input.trackingNumber ?? faT('trackingPending'),
               }
            )}</div>`,
         }),
   })
}

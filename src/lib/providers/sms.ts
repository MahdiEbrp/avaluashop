/**
 * The two SMS adapters.
 *
 * `LiveSmsProvider` is the pre-existing sms.ir call, moved here verbatim so its
 * behaviour — the explicit API-key check, the bounded timeout, the status
 * validation — cannot drift while the seam is introduced.
 *
 * `FakeSmsProvider` accepts the same input and records it. It does not *pretend*
 * to succeed silently: it writes a `CapturedMessage` row so the code that was
 * "sent" is readable, which is the only way a login flow can be demonstrated on
 * a machine with no SMS account.
 */
import prisma from '@/lib/prisma'

export interface TransactionalSmsInput {
   Mobile: string
   TemplateId: number
   Parameters: { name: string; value: string }[]
}

/** A message a fake adapter accepted. Mirrors `CapturedMessage`. */
export interface SmsMessage {
   id: string
   recipient: string
   body: string
   template: string | null
   createdAt: Date
}

export interface SmsProvider {
   readonly name: 'sms.ir' | 'fake'
   send(input: TransactionalSmsInput): Promise<unknown>
}

/** The live adapter: sms.ir's verify endpoint, unchanged. */
export class LiveSmsProvider implements SmsProvider {
   readonly name = 'sms.ir' as const

   async send({
      Mobile,
      TemplateId,
      Parameters,
   }: TransactionalSmsInput): Promise<unknown> {
      const apiKey = process.env.SMS_API_KEY
      if (!apiKey) {
         throw new Error('SMS_API_KEY_NOT_CONFIGURED')
      }

      const response = await fetch('https://api.sms.ir/v1/send/verify', {
         method: 'POST',
         signal: AbortSignal.timeout(10_000),
         headers: {
            'X-API-KEY': apiKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
         },
         body: JSON.stringify({
            TemplateId,
            Mobile,
            Parameters,
         }),
      })

      if (!response.ok) {
         throw new Error(`SMS_DELIVERY_FAILED:${response.status}`)
      }

      return await response.json()
   }
}

/**
 * Render the parameters into something a human can read.
 *
 * sms.ir templates are server-side, so the live adapter never sees the final
 * text. The fake has to render it itself, and it renders `Name: value` pairs
 * rather than inventing a template — a fabricated sentence would look more
 * realistic than it is, and the point of this row is to be read by an operator
 * who needs the exact code.
 */
export function renderSmsBody(input: TransactionalSmsInput) {
   const values = input.Parameters.map(
      (parameter) => `${parameter.name}: ${parameter.value}`
   ).join(' · ')

   const suffix = values ? ` — ${values}` : ''

   return `الگو #${input.TemplateId}${suffix}`
}

/** The recording adapter. */
export class FakeSmsProvider implements SmsProvider {
   readonly name = 'fake' as const

   async send(input: TransactionalSmsInput): Promise<{ delivered: true }> {
      await prisma.capturedMessage.create({
         data: {
            channel: 'sms',
            recipient: input.Mobile,
            subject: null,
            body: renderSmsBody(input),
            template: String(input.TemplateId),
         },
      })

      return { delivered: true }
   }
}

/** Newest captured SMS, for the admin screen and for tests. */
export async function readCapturedSms(limit = 50): Promise<SmsMessage[]> {
   const rows = await prisma.capturedMessage.findMany({
      where: { channel: 'sms' },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
         id: true,
         recipient: true,
         body: true,
         template: true,
         createdAt: true,
      },
   })

   return rows
}

export interface TransactionalSmsInput {
   Mobile: string
   TemplateId: number
   Parameters: { name: string; value: string }[]
}

/**
 * Sends a transactional verification SMS with explicit API-key checks, bounded
 * timeout, and HTTP status validation.
 */
export async function sendTransactionalSMS({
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

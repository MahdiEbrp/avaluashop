import { digitsOf } from '@/lib/digits'
import { deliverNotification } from '@/lib/notifications'
import { generateOtp, isOtpCoolingDown, otpFields } from '@/lib/otp'
import prisma from '@/lib/prisma'
import {
   AUTH_IP_POLICY,
   AUTH_SEND_POLICY,
   AUTH_TARGET_DAILY_POLICY,
   SMS_GLOBAL_HOURLY_POLICY,
   clientIp,
   consumeAll,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'
import { sendTransactionalSMS } from '@/lib/sms'
import { generateUnsubscribeToken } from '@/lib/unsubscribe'
import { getErrorResponse } from '@/lib/utils'
import { isIranianPhoneNumberValid } from '@/lib/validators'
import { NextRequest, NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

const tryPhoneSchema = z.object({
   phone: z.preprocess((val) => digitsOf(val), z.string().min(1).max(32)),
})

export async function POST(req: NextRequest) {
   try {
      const parsed = tryPhoneSchema.safeParse(await req.json())
      if (!parsed.success || !isIranianPhoneNumberValid(parsed.data.phone)) {
         return getErrorResponse(400, 'Incorrect phone')
      }

      const phone = parsed.data.phone
      const number = phone.toLowerCase()
      const ip = clientIp(req)

      const verdict = await consumeAll([
         {
            key: limitKey('otp-send-ip', ip, 'phone'),
            policy: AUTH_IP_POLICY,
         },
         {
            key: limitKey('otp-send-phone', ip, number),
            policy: AUTH_SEND_POLICY,
         },
         {
            key: limitKey('otp-daily-phone', 'global', number),
            policy: AUTH_TARGET_DAILY_POLICY,
         },
         {
            key: limitKey('sms-budget', 'global', 'transactional'),
            policy: SMS_GLOBAL_HOURLY_POLICY,
         },
      ])

      if (!verdict.allowed) {
         return tooManyRequests(verdict.retryAfterSeconds)
      }

      const existing = await prisma.user.findUnique({
         where: { phone: number },
         select: { otpExpiresAt: true, isBanned: true },
      })

      if (
         existing?.isBanned ||
         isOtpCoolingDown(existing?.otpExpiresAt ?? null)
      ) {
         return NextResponse.json({ status: 'success', phone }, { status: 200 })
      }

      const OTP = generateOtp()
      const fields = otpFields(number, OTP)

      await prisma.user.upsert({
         where: { phone: number },
         update: fields,
         /* Minted with the row so a new customer's unsubscribe link is a
            CSPRNG token, not the column's enumerable `cuid()` default. */
         create: {
            phone: number,
            ...fields,
            emailUnsubscribeToken: generateUnsubscribeToken(),
         },
      })

      await deliverNotification({
         channel: 'sms',
         template: 'otp',
         recipient: phone,
         context: { userId: number },
         send: () =>
            sendTransactionalSMS({
               Mobile: phone,
               TemplateId: 100_000,
               Parameters: [{ name: 'Code', value: OTP }],
            }),
      })

      return NextResponse.json({ status: 'success', phone }, { status: 200 })
   } catch (error) {
      if (error instanceof ZodError) {
         return getErrorResponse(400, 'failed validations', error)
      }

      console.error('[OTP_PHONE_TRY]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

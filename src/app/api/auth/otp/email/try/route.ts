import config from '@/config/site'
import Mail from '@/emails/verify'
import { sendMail } from '@/lib/mail'
import { deliverNotification } from '@/lib/notifications'
import { generateOtp, isOtpCoolingDown, otpFields } from '@/lib/otp'
import prisma from '@/lib/prisma'
import {
   AUTH_IP_POLICY,
   AUTH_SEND_POLICY,
   AUTH_TARGET_DAILY_POLICY,
   clientIp,
   consumeAll,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'
import { getErrorResponse } from '@/lib/utils'
import { isEmailValid } from '@/lib/validators'
import messages from '@/message/fa.json'
import { render } from '@react-email/render'
import { createTranslator } from 'next-intl'
import { NextRequest, NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

const apiT = createTranslator({ locale: 'fa', messages, namespace: 'api' })

const tryBodySchema = z.object({
   email: z.string().trim().min(1).max(200),
})

export async function POST(req: NextRequest) {
   try {
      const parsed = tryBodySchema.safeParse(await req.json())
      if (!parsed.success || !isEmailValid(parsed.data.email)) {
         return getErrorResponse(400, 'Incorrect Email')
      }

      const email = parsed.data.email
      const address = email.toLowerCase()
      const ip = clientIp(req)

      const verdict = await consumeAll([
         {
            key: limitKey('otp-send-ip', ip, 'email'),
            policy: AUTH_IP_POLICY,
         },
         {
            key: limitKey('otp-send-email', ip, address),
            policy: AUTH_SEND_POLICY,
         },
         {
            key: limitKey('otp-daily-email', 'global', address),
            policy: AUTH_TARGET_DAILY_POLICY,
         },
      ])

      if (!verdict.allowed) {
         return tooManyRequests(verdict.retryAfterSeconds)
      }

      const existing = await prisma.user.findUnique({
         where: { email: address },
         select: { otpExpiresAt: true, isBanned: true },
      })

      if (existing?.isBanned || isOtpCoolingDown(existing?.otpExpiresAt ?? null)) {
         return NextResponse.json(
            { status: 'success', email: address },
            { status: 200 }
         )
      }

      const OTP = generateOtp()
      const fields = otpFields(address, OTP)

      await prisma.user.upsert({
         where: { email: address },
         update: fields,
         create: { email: address, ...fields },
      })

      /* Render first: a template failure is a code bug, not a delivery
         failure, and must not be reported as an SMTP problem. */
      const html = await render(Mail({ code: OTP, name: config.name }))

      /* The response to the customer is identical whether or not delivery
         worked (never reveal whether an address is registered), but a failure
         now leaves a structured, alertable line instead of a bare error. */
      await deliverNotification({
         channel: 'email',
         template: 'otp',
         recipient: address,
         context: { userId: address },
         send: () =>
            sendMail({
               name: config.name,
               to: address,
               subject: apiT('otpSubject'),
               html,
            }),
      })

      return NextResponse.json(
         { status: 'success', email: address },
         { status: 200 }
      )
   } catch (error) {
      if (error instanceof ZodError) {
         return getErrorResponse(400, 'failed validations', error)
      }

      console.error('[OTP_EMAIL_TRY]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

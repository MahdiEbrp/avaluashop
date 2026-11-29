import config from '@/config/site'
import Mail from '@/emails/verify'
import { sendMail } from '@/lib/mail'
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

      await sendMail({
         name: config.name,
         to: address,
         subject: apiT('otpSubject'),
         html: await render(Mail({ code: OTP, name: config.name })),
      }).catch((error: unknown) => {
         console.error('[OTP_EMAIL_DELIVERY]', error)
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

import config from '@/config/site'
import { adminOnly } from '@/lib/admin-scope'
import Mail from '@/emails/verify'
import { sendMail } from '@/lib/mail'
import { generateOtp, isOtpCoolingDown, otpFields } from '@/lib/otp'
import prisma from '@/lib/prisma'
import {
   AUTH_IP_POLICY,
   AUTH_SEND_POLICY,
   AUTH_TARGET_DAILY_POLICY,
   clientIp,
   consume,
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

const adminTrySchema = z.object({
   email: z.string().trim().min(1).max(200),
})

export async function POST(req: NextRequest) {
   try {
      const parsed = adminTrySchema.safeParse(await req.json())
      if (!parsed.success || !isEmailValid(parsed.data.email)) {
         return getErrorResponse(400, 'Incorrect Email')
      }

      const address = parsed.data.email.toLowerCase()
      const ip = clientIp(req)

      /* The admin door gets per-IP, per-(IP, address), and global daily caps;
         the admin address is the most valuable target in the app. */
      const verdict = await consumeAll([
         {
            key: limitKey('admin-otp-send-ip', ip, 'email'),
            policy: AUTH_IP_POLICY,
         },
         {
            key: limitKey('admin-otp-send', ip, address),
            policy: AUTH_SEND_POLICY,
         },
      ])

      if (!verdict.allowed) return tooManyRequests(verdict.retryAfterSeconds)

      /* An unknown address gets the exact same response as a known one, so the
         endpoint cannot be used to enumerate admin accounts. The cooldown is
         silent for the same reason: no 429 for a real admin only.

         `adminOnly()` is not an enumeration guard — it is the authorisation
         guard. `User` holds customers as well, and a customer who shares an
         address with a former `Owner` row would otherwise be issued an admin
         sign-in code for their own mailbox. Filtering in the query (rather
         than after it) keeps the response timing identical for the two
         uninteresting cases: no such user, and a customer. */
      const owner = await prisma.user.findFirst({
         where: {
            email: { equals: address, mode: 'insensitive' },
            ...adminOnly(),
         },
         select: { id: true, otpExpiresAt: true },
      })

      if (owner && !isOtpCoolingDown(owner.otpExpiresAt)) {
         /* The daily budget is spent only when a code is really issued. Charged
            up front it let anyone burn an admin's 15 deliveries for the day with
            fifteen requests that sent no mail at all. */
         const daily = await consume(
            limitKey('admin-otp-daily', 'global', address),
            AUTH_TARGET_DAILY_POLICY
         )
         if (!daily.allowed) return tooManyRequests(daily.retryAfterSeconds)

         const OTP = generateOtp()

         await prisma.user.update({
            where: { id: owner.id },
            data: otpFields(address, OTP),
         })

         // Delivery is best-effort; a failure is logged, never returned.
         await sendMail({
            name: config.name,
            to: address,
            subject: apiT('otpSubject'),
            html: await render(Mail({ code: OTP, name: config.name })),
         }).catch((error: unknown) => {
            console.error('[ADMIN_OTP_EMAIL_DELIVERY]', error)
         })
      }

      return NextResponse.json(
         { status: 'success', email: address },
         { status: 200 }
      )
   } catch (error) {
      if (error instanceof ZodError) {
         return getErrorResponse(400, 'failed validations', error)
      }

      console.error('[ADMIN_OTP_TRY]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

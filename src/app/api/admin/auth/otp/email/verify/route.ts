import { adminOnly } from '@/lib/admin-scope'
import { digitsOf } from '@/lib/digits'
import {
   OTP_MAX_ATTEMPTS,
   OTP_PATTERN,
   isOtpUsable,
   otpMatches,
} from '@/lib/otp'
import prisma from '@/lib/prisma'
import {
   AUTH_VERIFY_IP_POLICY,
   AUTH_VERIFY_POLICY,
   clientIp,
   consumeAll,
   forget,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'
import { ADMIN_SESSION_MINUTES, startSession } from '@/lib/session'
import { getErrorResponse } from '@/lib/utils'
import { NextRequest } from 'next/server'
import { ZodError, z } from 'zod'

const verifyBody = z.object({
   email: z.coerce.string().min(3).max(200),
   OTP: z.preprocess((value) => digitsOf(value), z.string().regex(OTP_PATTERN)),
})

const OWNER_CHALLENGE_SELECT = {
   id: true,
   otpHash: true,
   otpExpiresAt: true,
   otpAttempts: true,
} as const

export async function POST(req: NextRequest) {
   try {
      const { email: rawEmail, OTP } = verifyBody.parse(await req.json())
      const email = rawEmail.toLowerCase()
      const ip = clientIp(req)

      const attemptKey = limitKey('admin-otp-verify', ip, email)
      const verdict = await consumeAll([
         {
            key: limitKey('admin-otp-verify-ip', ip, 'email'),
            policy: AUTH_VERIFY_IP_POLICY,
         },
         { key: attemptKey, policy: AUTH_VERIFY_POLICY },
      ])

      if (!verdict.allowed) return tooManyRequests(verdict.retryAfterSeconds)

      /* Case-insensitive so a row stored as Owner@Example.com still matches.
         `adminOnly()` because `User` also holds customers: without it a
         customer row could match here, and `isOtpUsable` only checks that a
         challenge exists, not that the caller was ever allowed to have one. */
      const owner = await prisma.user.findFirst({
         where: { email: { equals: email, mode: 'insensitive' }, ...adminOnly() },
         select: OWNER_CHALLENGE_SELECT,
      })

      if (!owner || !isOtpUsable(owner))
         return getErrorResponse(401, 'INVALID OTP')

      const reserved = await prisma.user.updateMany({
         where: {
            id: owner.id,
            otpHash: owner.otpHash,
            otpAttempts: { lt: OTP_MAX_ATTEMPTS },
         },
         data: { otpAttempts: { increment: 1 } },
      })

      if (reserved.count === 0 || !otpMatches(owner.otpHash, email, OTP)) {
         return getErrorResponse(401, 'INVALID OTP')
      }

      await prisma.user.update({
         where: { id: owner.id },
         data: { otpHash: null, otpExpiresAt: null, otpAttempts: 0 },
      })

      await forget(attemptKey)

      return await startSession(
         { sub: owner.id, role: 'admin' },
         ADMIN_SESSION_MINUTES
      )
   } catch (error: unknown) {
      if (error instanceof ZodError) {
         return getErrorResponse(400, 'failed validations', error)
      }

      console.error('[ADMIN_OTP_VERIFY]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

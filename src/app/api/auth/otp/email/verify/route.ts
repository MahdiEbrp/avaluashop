import { mergeGuestCart, parseGuestCart } from '@/lib/cart-merge'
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
import { USER_SESSION_MINUTES, startSession } from '@/lib/session'
import { getErrorResponse } from '@/lib/utils'
import { NextRequest } from 'next/server'
import { ZodError, z } from 'zod'

const verifyBody = z.object({
   email: z.coerce.string().min(3).max(200),
   OTP: z.preprocess((value) => digitsOf(value), z.string().regex(OTP_PATTERN)),
   /* Validated line by line in parseGuestCart, never trusted here. */
   cart: z.unknown().optional(),
})

const CHALLENGE_SELECT = {
   id: true,
   otpHash: true,
   otpExpiresAt: true,
   otpAttempts: true,
   isBanned: true,
} as const

export async function POST(req: NextRequest) {
   try {
      /* The body is attacker-controlled: validate before it touches a query. */
      const { email, OTP, cart } = verifyBody.parse(await req.json())
      const address = email.toLowerCase()
      const ip = clientIp(req)

      const attemptKey = limitKey('otp-verify-email', ip, address)
      const verdict = await consumeAll([
         { key: limitKey('otp-verify-ip', ip, 'email'), policy: AUTH_VERIFY_IP_POLICY },
         { key: attemptKey, policy: AUTH_VERIFY_POLICY },
      ])

      if (!verdict.allowed) return tooManyRequests(verdict.retryAfterSeconds)

      const user = await prisma.user.findUnique({
         where: { email: address },
         select: CHALLENGE_SELECT,
      })

      if (!user || user.isBanned || !isOtpUsable(user)) {
         return getErrorResponse(401, 'INVALID OTP')
      }

      /* Reserve the attempt before comparing, in one conditional write. Parallel
         guesses then cannot all read the counter before any of them increments it. */
      const reserved = await prisma.user.updateMany({
         where: {
            id: user.id,
            otpHash: user.otpHash,
            otpAttempts: { lt: OTP_MAX_ATTEMPTS },
         },
         data: { otpAttempts: { increment: 1 } },
      })

      if (reserved.count === 0 || !otpMatches(user.otpHash, address, OTP)) {
         return getErrorResponse(401, 'INVALID OTP')
      }

      /* Single use: the code is burned as soon as it verifies. */
      const verified = await prisma.user.update({
         where: { id: user.id },
         data: {
            isEmailVerified: true,
            otpHash: null,
            otpExpiresAt: null,
            otpAttempts: 0,
         },
      })

      await forget(attemptKey)
      await mergeGuestCart(verified.id, parseGuestCart(cart))

      return await startSession(
         { sub: verified.id, role: 'user' },
         USER_SESSION_MINUTES
      )
   } catch (error: unknown) {
      if (error instanceof ZodError) {
         return getErrorResponse(400, 'failed validations', error)
      }

      console.error('[OTP_EMAIL_VERIFY]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

import { adminOnly } from '@/lib/admin-scope'
import { hashPassword, verifyPassword } from '@/lib/password'
import {
   findRecoveryCodeIndex,
   hashRecoveryCode,
   withoutRecoveryCode,
} from '@/lib/recovery-codes'
import prisma from '@/lib/prisma'
import {
   AUTH_VERIFY_IP_POLICY,
   AUTH_VERIFY_POLICY,
   type LimitPolicy,
   clientIp,
   consumeAll,
   forget,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'
import { ADMIN_SESSION_MINUTES, startSession } from '@/lib/session'
import { getErrorResponse } from '@/lib/utils'
import { isEmailValid } from '@/lib/validators'
import { NextRequest } from 'next/server'
import { ZodError, z } from 'zod'

/**
 * Administrator sign-in with e-mail + password.
 *
 * This is the second door to the same room: the OTP endpoints are untouched and
 * every existing operator can keep using them. Both doors end in the same
 * `startSession({ role: 'admin' })` call, so the token, the cookies, the admin
 * role and the revocation store are identical.
 *
 * Credential handling:
 *   - the stored secret is an Argon2id hash; the plaintext is never stored,
 *     logged or returned;
 *   - an unknown address, an account with no password (OTP-only) and a wrong
 *     password all produce the *same* 401 body, so the endpoint cannot be used
 *     to discover which addresses are administrators;
 *   - failed attempts are rate-limited per (IP, address) and per IP, and the
 *     bucket is cleared only after a success.
 */

const bodySchema = z.object({
   email: z.string().trim().min(3).max(200),
   password: z.string().min(1).max(200),
})

const ADMIN_CREDENTIALS_SELECT = {
   id: true,
   passwordHash: true,
   recoveryCodeHashes: true,
} as const

const INVALID_CREDENTIALS = 'INVALID CREDENTIALS'

/**
 * A bucket that does not include the caller's address.
 *
 * The per-(IP, address) and per-IP buckets alone leave one hole: an attacker
 * with a pool of addresses gets five guesses per address against the *same*
 * administrator, forever. OTP sign-in closes that with a database counter on
 * the challenge; a password has no per-challenge state to count, so the target
 * itself needs a budget.
 *
 * Twenty attempts per ten minutes is far more than an operator needs (a typo
 * or two) and far less than a brute-force needs against a 12-character
 * password. The window is short on purpose: a targeted lockout is annoying,
 * a compromised administrator account is not recoverable.
 */
export const ADMIN_PASSWORD_TARGET_POLICY: LimitPolicy = {
   limit: 20,
   windowMs: 10 * 60_000,
}

/* Hashed once, at first use, from a value nobody knows: an unknown address
   must spend the same CPU as a wrong password for a known one, without a hash
   literal living in the source. */
let dummyPasswordHash: Promise<string> | null = null

function spendVerificationTime(): Promise<boolean> {
   dummyPasswordHash ??= hashPassword(`dummy-${crypto.randomUUID()}`)

   return dummyPasswordHash.then((digest) => verifyPassword(digest, '?'))
}

export async function POST(req: NextRequest) {
   try {
      const { email: rawEmail, password } = bodySchema.parse(await req.json())
      const email = rawEmail.toLowerCase()

      /* Validation failures answer exactly like wrong credentials: a
         `400 INVALID EMAIL` would tell an attacker that the address is
         syntactically special, and the form already validates it. */
      if (!isEmailValid(email)) {
         return getErrorResponse(401, INVALID_CREDENTIALS)
      }

      const ip = clientIp(req)
      const attemptKey = limitKey('admin-password', ip, email)
      const targetKey = limitKey('admin-password-target', 'global', email)

      const verdict = await consumeAll([
         {
            key: limitKey('admin-password-ip', ip, 'login'),
            policy: AUTH_VERIFY_IP_POLICY,
         },
         { key: attemptKey, policy: AUTH_VERIFY_POLICY },
         { key: targetKey, policy: ADMIN_PASSWORD_TARGET_POLICY },
      ])

      if (!verdict.allowed) return tooManyRequests(verdict.retryAfterSeconds)

      /* `adminOnly()` is load-bearing, not defensive: the column this selects
         is `passwordHash`, and a customer who ever set a storefront password
         holds one too. Matching their row here would make "sign in to the
         admin panel" accept a customer's password. Filtering in the query also
         keeps a customer row costing the same as no row at all. */
      const owner = await prisma.user.findFirst({
         where: { email: { equals: email, mode: 'insensitive' }, ...adminOnly() },
         select: ADMIN_CREDENTIALS_SELECT,
      })

      /* No account, or an OTP-only account: still perform a verification
         against a throwaway hash so the response time does not reveal which
         case it was. */
      if (!owner?.passwordHash) {
         await spendVerificationTime()
         return getErrorResponse(401, INVALID_CREDENTIALS)
      }

      const matches = await verifyPassword(owner.passwordHash, password)

      if (!matches) {
         /* The same field accepts a one-time recovery code: on a deployment with
            no working mailbox it is the only way back in. The code is consumed
            by a conditional `updateMany`, so two concurrent requests holding the
            same code cannot both succeed — one of them updates a row that no
            longer contains it and is refused. */
         const index = findRecoveryCodeIndex(owner.recoveryCodeHashes, password)

         if (index === -1) return getErrorResponse(401, INVALID_CREDENTIALS)

         const remaining = withoutRecoveryCode(owner.recoveryCodeHashes, index)
         /* `has` compares stored *digests*; the plaintext never reaches a
            column, and the condition is what makes two racing requests with the
            same code resolve to one success. */
         const consumed = await prisma.user.updateMany({
            where: {
               id: owner.id,
               recoveryCodeHashes: { has: hashRecoveryCode(password) },
            },
            data: { recoveryCodeHashes: remaining },
         })

         if (consumed.count !== 1) {
            return getErrorResponse(401, INVALID_CREDENTIALS)
         }
      }

      /* A success clears the two per-caller budgets; the target budget keeps
         its history for the rest of its window, so a real account cannot be
         used as a free probe after one lucky guess. */
      await forget(attemptKey)

      return await startSession(
         { sub: owner.id, role: 'admin' },
         ADMIN_SESSION_MINUTES
      )
   } catch (error) {
      /* A malformed or partial body is indistinguishable from a wrong
         password: answering differently would leak that the shape of the
         request matters, and the form validates it anyway. */
      if (error instanceof ZodError || error instanceof SyntaxError) {
         return getErrorResponse(401, INVALID_CREDENTIALS)
      }

      console.error('[ADMIN_PASSWORD_LOGIN]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

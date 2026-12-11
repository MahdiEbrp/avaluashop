import { adminOnly } from '@/lib/admin-scope'
import { hashPassword, validateNewPassword } from '@/lib/password'
import prisma from '@/lib/prisma'
import {
   AUTH_VERIFY_IP_POLICY,
   clientIp,
   consumeAll,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'
import { revokeSubjectSessions } from '@/lib/session-store'
import { getErrorResponse } from '@/lib/utils'
import { NextRequest, NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import { ZodError, z } from 'zod'

const schema = z
   .object({
      token: z.string().regex(/^[a-f0-9]{64}$/),
      password: z.string().max(128),
      confirmation: z.string().max(128),
   })
   .strict()
export async function POST(req: NextRequest) {
   const verdict = await consumeAll([
      {
         key: limitKey('owner-reset-verify', clientIp(req), 'reset'),
         policy: AUTH_VERIFY_IP_POLICY,
      },
   ])
   if (!verdict.allowed) return tooManyRequests(verdict.retryAfterSeconds)
   try {
      const { token, password, confirmation } = schema.parse(await req.json())
      if (validateNewPassword(password, confirmation))
         return getErrorResponse(400, 'INVALID PASSWORD')
      const digest = createHash('sha256').update(token).digest('hex')
      /* Only an administrator can hold a reset hash — the column is shared
         with the 30-minute invitation link. `findFirst` rather than
         `findUnique` because the filter is no longer a bare unique key. */
      const owner = await prisma.user.findFirst({
         where: { passwordResetHash: digest, ...adminOnly() },
         select: { id: true, email: true, passwordResetExpiresAt: true },
      })
      if (
         !owner?.passwordResetExpiresAt ||
         owner.passwordResetExpiresAt <= new Date()
      )
         return getErrorResponse(400, 'INVALID RESET LINK')
      const passwordHash = await hashPassword(password)
      await revokeSubjectSessions('admin', owner.id)
      const updated = await prisma.user.updateMany({
         where: {
            id: owner.id,
            email: owner.email,
            passwordResetHash: digest,
            passwordResetExpiresAt: { gt: new Date() },
         },
         data: {
            passwordHash,
            passwordUpdatedAt: new Date(),
            passwordResetHash: null,
            passwordResetExpiresAt: null,
         },
      })
      if (updated.count !== 1)
         return getErrorResponse(400, 'INVALID RESET LINK')
      // Close the window in which a session could be issued while the password was changing.
      await revokeSubjectSessions('admin', owner.id)
      return NextResponse.json({ status: 'success' })
   } catch (error) {
      if (error instanceof ZodError || error instanceof SyntaxError)
         return getErrorResponse(400, 'INVALID RESET LINK')
      console.error('[OWNER_RESET]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

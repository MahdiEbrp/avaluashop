import config from '@/config/site'
import { adminOnly } from '@/lib/admin-scope'
import { forbidden, requirePermission } from '@/lib/require-permission'
import { sendMail } from '@/lib/mail'
import prisma from '@/lib/prisma'
import {
   AUTH_SEND_POLICY,
   clientIp,
   consumeAll,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'
import { absoluteUrl } from '@/lib/site-url'
import { getErrorResponse } from '@/lib/utils'
import { NextRequest, NextResponse } from 'next/server'
import { createHash, randomBytes } from 'node:crypto'

export async function POST(
   req: NextRequest,
   { params }: Readonly<{ params: Promise<{ ownerId: string }> }>
) {
   const actor = await requirePermission(req, 'users', 'write')
   if (!actor) return forbidden()
   const { ownerId } = await params
   if (actor.id !== ownerId) return getErrorResponse(403, 'FORBIDDEN')
   /* The rest of this file uses it as a plain id — rate-limit keys, `where`
      clauses, cleanup queries — so the narrowing happens once, here. */
   const actorId = actor.id
   const limit = await consumeAll([
      {
         key: limitKey('owner-reset', clientIp(req), actorId),
         policy: AUTH_SEND_POLICY,
      },
   ])
   if (!limit.allowed) return tooManyRequests(limit.retryAfterSeconds)
   let digest = ''
   try {
      /* Scoped to administrators even though `actorId === ownerId` was checked
         above: the identity of the account is settled, but a customer id that
         somehow got an admin token must not be able to mint a reset link. */
      const owner = await prisma.user.findFirst({
         where: { id: actorId, ...adminOnly() },
         select: { email: true },
      })
      if (!owner) return getErrorResponse(404, 'OWNER NOT FOUND')
      /* An administrator without an address cannot receive the link. The
         install wizard requires one, so this is a data-integrity guard rather
         than a branch an operator is expected to hit — but the column is
         nullable now, and mailing "" would fail later with a worse message. */
      if (!owner.email) return getErrorResponse(409, 'OWNER HAS NO EMAIL')
      const token = randomBytes(32).toString('hex')
      digest = createHash('sha256').update(token).digest('hex')
      const challenge = await prisma.user.updateMany({
         where: { id: actorId, email: owner.email },
         data: {
            passwordResetHash: digest,
            passwordResetExpiresAt: new Date(Date.now() + 30 * 60_000),
         },
      })
      if (challenge.count !== 1) return getErrorResponse(409, 'OWNER CHANGED')
      const url = `${absoluteUrl('/admin/login/reset-password')}#${token}`
      await sendMail({
         name: config.name,
         to: owner.email,
         subject: 'بازنشانی رمز مدیر',
         html: `<p dir="rtl">برای بازنشانی رمز مدیریت از پیوند زیر استفاده کنید. این پیوند ۳۰ دقیقه اعتبار دارد و تنها یک بار قابل استفاده است.</p><p><a href="${url}">بازنشانی رمز عبور</a></p>`,
      })
      return NextResponse.json({ status: 'sent' })
   } catch (error) {
      if (digest)
         await prisma.user
            .updateMany({
               where: { id: actorId, passwordResetHash: digest },
               data: { passwordResetHash: null, passwordResetExpiresAt: null },
            })
            .catch((cleanupError: unknown) => {
               console.error('[OWNER_RESET_CLEANUP]', cleanupError)
            })
      console.error('[OWNER_RESET_SEND]', error)
      return getErrorResponse(500, 'RESET DELIVERY FAILED')
   }
}

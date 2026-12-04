import config from '@/config/site'
import { sendMail } from '@/lib/mail'
import prisma from '@/lib/prisma'
import {
   AUTH_SEND_POLICY,
   clientIp,
   consumeAll,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'
import { adminId } from '@/lib/require-admin'
import { absoluteUrl } from '@/lib/site-url'
import { getErrorResponse } from '@/lib/utils'
import { NextRequest, NextResponse } from 'next/server'
import { createHash, randomBytes } from 'node:crypto'

export async function POST(
   req: NextRequest,
   { params }: Readonly<{ params: Promise<{ ownerId: string }> }>
) {
   const actor = adminId(req)
   if (!actor) return getErrorResponse(401, 'UNAUTHORIZED')
   const { ownerId } = await params
   if (actor !== ownerId) return getErrorResponse(403, 'FORBIDDEN')
   const limit = await consumeAll([
      {
         key: limitKey('owner-reset', clientIp(req), actor),
         policy: AUTH_SEND_POLICY,
      },
   ])
   if (!limit.allowed) return tooManyRequests(limit.retryAfterSeconds)
   let digest = ''
   try {
      const owner = await prisma.owner.findUnique({
         where: { id: actor },
         select: { email: true },
      })
      if (!owner) return getErrorResponse(404, 'OWNER NOT FOUND')
      const token = randomBytes(32).toString('hex')
      digest = createHash('sha256').update(token).digest('hex')
      const challenge = await prisma.owner.updateMany({
         where: { id: actor, email: owner.email },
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
         await prisma.owner
            .updateMany({
               where: { id: actor, passwordResetHash: digest },
               data: { passwordResetHash: null, passwordResetExpiresAt: null },
            })
            .catch((cleanupError: unknown) => {
               console.error('[OWNER_RESET_CLEANUP]', cleanupError)
            })
      console.error('[OWNER_RESET_SEND]', error)
      return getErrorResponse(500, 'RESET DELIVERY FAILED')
   }
}

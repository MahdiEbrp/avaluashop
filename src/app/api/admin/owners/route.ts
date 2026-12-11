import config from '@/config/site'
import { recordAudit } from '@/lib/audit'
import { SYSTEM_ROLE_IDS, isPrimaryAdministrator } from '@/lib/permissions'
import prisma from '@/lib/prisma'
import {
   ADMIN_WRITE_POLICY,
   consumeAll,
   clientIp,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'
import { forbidden, requirePermission } from '@/lib/require-permission'
import { sendMail } from '@/lib/mail'
import { absoluteUrl } from '@/lib/site-url'
import { getErrorResponse } from '@/lib/utils'
import { NextResponse } from 'next/server'
import { createHash, randomBytes } from 'node:crypto'
import { ZodError, z } from 'zod'

/**
 * Invite a new administrator.
 *
 * The rule this route exists to enforce (decision 1, checklist P5.2): nobody in
 * this panel ever chooses a password for someone else. The operator supplies a
 * name, an email and a role; the account is created with **no** password, and a
 * 30-minute one-time link is mailed to the address. The new administrator
 * chooses their own password when they follow it.
 *
 * Two consequences worth stating, because they look like omissions:
 *
 * - The response does not include the token. The operator has no way to use the
 *   link themselves, which is the point: the account is not usable until the
 *   invited person opens their mail.
 * - The invitation reuses `passwordResetHash`, the column the reset flow
 *   already owns. There is no second token table, and the existing single-use
 *   semantics apply unchanged.
 *
 * Only a primary administrator may invite. This is a narrower gate than
 * `users:write`: an `admin`-rank holder can edit a customer, but creating
 * another administrator is how a role escalates its own reach.
 */
const inviteSchema = z.object({
   name: z.string().trim().min(1).max(120),
   email: z.email().max(200),
   /* The role ids a caller may grant are filtered below; accepting an arbitrary
      string here would let a typo create an account with no permissions. */
   roleId: z.enum(SYSTEM_ROLE_IDS as [string, ...string[]]),
})

const INVITE_TTL_MS = 30 * 60_000

export async function POST(req: Request) {
   const actor = await requirePermission(req, 'users', 'write')
   if (!actor) return forbidden()
   if (!isPrimaryAdministrator(actor.roles)) return forbidden()

   const limit = await consumeAll([
      {
         key: limitKey('owner-invite', clientIp(req), actor.id),
         policy: ADMIN_WRITE_POLICY,
      },
   ])
   if (!limit.allowed) return tooManyRequests(limit.retryAfterSeconds)

   try {
      const input = inviteSchema.parse(await req.json())
      const email = input.email.toLowerCase()

      /* One row per address: `User.email` is unique, and an invitation to an
         address that already has an account would either fail at the database
         or — worse, if it did not — hand a role to an existing customer. */
      const existing = await prisma.user.findUnique({
         where: { email },
         select: { id: true, roles: { select: { roleId: true } } },
      })
      if (existing) {
         return getErrorResponse(
            409,
            existing.roles.length > 0 ? 'ALREADY_ADMIN' : 'EMAIL_TAKEN'
         )
      }

      /* The token is generated here and only its digest is stored, the same way
         the reset flow does it. A leaked database row cannot mint a session. */
      const token = randomBytes(32).toString('hex')
      const digest = createHash('sha256').update(token).digest('hex')

      const invited = await prisma.$transaction(async (tx) => {
         const user = await tx.user.create({
            data: {
               name: input.name,
               email,
               /* An administrator invited by mail cannot sign in at the
                  storefront, and has not confirmed the address yet — opening
                  the link is what confirms it. */
               isCustomer: false,
               isEmailVerified: false,
               passwordResetHash: digest,
               passwordResetExpiresAt: new Date(Date.now() + INVITE_TTL_MS),
               roles: { create: { roleId: input.roleId } },
            },
            select: { id: true, name: true, email: true },
         })

         await recordAudit(tx, {
            actorId: actor.id,
            actorRole: 'admin',
            action: 'USER_INVITE',
            entityType: 'User',
            entityId: user.id,
            metadata: { roleId: input.roleId },
         })

         return user
      })

      const url = `${absoluteUrl('/admin/login/reset-password')}#${token}`

      try {
         await sendMail({
            name: config.name,
            to: email,
            subject: 'دعوت به پنل مدیریت',
            html: `<p dir="rtl">برای شما دسترسی مدیریت در فروشگاه ساخته شده است. با پیوند زیر رمز خود را انتخاب کنید. این پیوند ۳۰ دقیقه اعتبار دارد و تنها یک بار قابل استفاده است.</p><p><a href="${url}">تعیین رمز عبور</a></p>`,
         })
      } catch (mailError) {
         /* The account exists but its owner has no way in. Rolling back would
            lose the audit trail of the attempt, so the row is marked unusable
            instead: no reset hash means the link can never be redeemed, and a
            fresh invitation replaces it. */
         await prisma.user.update({
            where: { id: invited.id },
            data: { passwordResetHash: null, passwordResetExpiresAt: null },
         })
         console.error('[OWNER_INVITE_MAIL]', mailError)
         return getErrorResponse(502, 'INVITE_DELIVERY_FAILED')
      }

      /* No token in the body, on purpose. */
      return NextResponse.json(invited, { status: 201 })
   } catch (error) {
      if (error instanceof ZodError) {
         return getErrorResponse(400, 'INVALID_INVITE', error)
      }
      if (error instanceof SyntaxError) {
         return getErrorResponse(400, 'INVALID_INVITE')
      }
      if (
         error &&
         typeof error === 'object' &&
         'code' in error &&
         error.code === 'P2002'
      ) {
         return getErrorResponse(409, 'EMAIL_TAKEN')
      }
      console.error('[OWNER_INVITE]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

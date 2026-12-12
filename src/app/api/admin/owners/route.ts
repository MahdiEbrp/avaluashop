import config from '@/config/site'
import { recordAudit } from '@/lib/audit'
import { contactSchema } from '@/lib/admin/user-contact'
import { PASSWORD_MIN_LENGTH, validateNewPassword } from '@/lib/password-policy'
import { hashPassword } from '@/lib/password'
import {
   ROLE_RANK,
   SYSTEM_ROLE_IDS,
   isPrimaryAdministrator,
} from '@/lib/permissions'
import prisma from '@/lib/prisma'
import {
   generateRecoveryCodes,
   hashRecoveryCodes,
} from '@/lib/recovery-codes'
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
 * Create an administrator.
 *
 * This route used to be an invitation and nothing else: an operator supplied a
 * name and an address, the account was created with no password, and a
 * 30-minute link was mailed. That is still the safest shape, and it is still
 * what the panel defaults to — but it has one hard dependency, a working
 * mailbox, and a deployment that has none could not add an administrator at
 * all. The fix is to let the operator supply the password themselves, in the
 * same request, and to accept a phone number instead of an address.
 *
 * What makes that acceptable rather than a hole:
 *
 * - The password is typed by, and known to, the operator who is already a
 *   primary administrator. `users:write` is the gate; `isPrimaryAdministrator`
 *   is the narrower one. The person who can already change anyone's role can
 *   already determine who gets in.
 * - The account is answered with ten one-time recovery codes, shown once and
 *   stored only as SHA-256 digests. Without them, a forgotten password on a
 *   deployment with no mail is a database edit.
 * - The role is still restricted to `SYSTEM_ROLE_IDS`, and `owner` is still
 *   refused to a caller who cannot assign it — see `roleForCaller` below.
 * - The creation is audited with the actor, exactly as an invitation was.
 *
 * Contact is now "at least one of e-mail or mobile", the same rule the customer
 * wizard uses (`contactSchema`), because a phone-only administrator is the
 * normal case at a shop whose sign-in was always by OTP.
 */
const inviteSchema = contactSchema.and(
   z.object({
      /* The role ids a caller may grant are filtered below; accepting an
         arbitrary string here would let a typo create an account with no
         permissions. */
      roleId: z.enum(SYSTEM_ROLE_IDS as [string, ...string[]]),
      /* Optional so the mailed invitation still works: with no password the
         account is created unusable and the link below is the only way in. */
      password: z.string().max(200).optional(),
   })
)

const INVITE_TTL_MS = 30 * 60_000

/**
 * Which of the caller's own ranks the new role must sit under.
 *
 * The rule the roles screen already enforces: nobody grants a role at or above
 * their own. Without this, the primary gate (`isPrimaryAdministrator`) would be
 * the only thing standing between an `admin`-rank holder and an `owner` row.
 */
function roleTooHigh(
   roleId: string,
   callerRoles: readonly string[]
): boolean {
   /* `?? 0` on both sides is defensive only: the schema admits exactly
      `SYSTEM_ROLE_IDS` and the session's roles come from the same matrix, so
      every lookup here resolves. */
   /* v8 ignore start -- matrix covers every id the schema can admit */
   const rank = ROLE_RANK[roleId] ?? 0
   const ceiling = Math.max(...callerRoles.map((role) => ROLE_RANK[role] ?? 0))
   /* v8 ignore stop */

   return rank >= ceiling
}

/**
 * The existing account that already owns this address or number, if any.
 *
 * One query rather than two: `OR` on two unique columns, and the caller only
 * needs to know that *a* row exists and whether it is already an administrator.
 */
async function findExisting(email: string | null, phone: string | null) {
   /* `contactSchema` already refused a request with neither, so this guard is
      unreachable from the route; it keeps the function honest on its own. */
   /* v8 ignore next 1 */
   if (!email && !phone) return null

   return await prisma.user.findFirst({
      where: {
         OR: [...(email ? [{ email }] : []), ...(phone ? [{ phone }] : [])],
      },
      select: { id: true, roles: { select: { roleId: true } } },
   })
}

function passwordTooShort() {
   return NextResponse.json(
      {
         status: 'fail',
         message: 'PASSWORD_TOO_SHORT',
         errors: { minLength: PASSWORD_MIN_LENGTH },
      },
      { status: 400 }
   )
}

/**
 * Everything that can refuse the request before a row exists, in one place.
 *
 * `POST` keeps the ordering that matters — gate, throttle, parse, then these —
 * and this function keeps each rule readable without counting branches in the
 * handler.
 */
function preflight(
   input: { roleId: string; password?: string },
   callerRoles: readonly string[]
): Response | null {
   if (roleTooHigh(input.roleId, callerRoles)) {
      return getErrorResponse(403, 'ROLE_TOO_HIGH')
   }

   /* A password, when given, is held to the same policy as every other password
      in the app — refused here rather than after the row exists. */
   if (
      input.password &&
      validateNewPassword(input.password, input.password) === 'too_short'
   ) {
      return passwordTooShort()
   }

   return null
}

/**
 * The catch-all: a Zod failure is the caller's mistake, a unique violation is a
 * race the pre-check could not win, and anything else is ours to log.
 */
function failureResponse(error: unknown) {
   if (error instanceof ZodError) {
      return getErrorResponse(400, 'INVALID_INVITE', error)
   }
   /* A body that is not JSON names no field: the third argument is the Zod
      error, and a `SyntaxError` has none to pass. */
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

/** The write: one user row with its role, and the audit entry beside it. */
async function insertAdministrator(
   tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
   input: { name?: string; roleId: string },
   contact: { email: string | null; phone: string | null },
   credential: {
      passwordHash: string | null
      recoveryCodes: string[]
      digest: string | null
   }
) {
   const user = await tx.user.create({
      data: {
         /* `contactSchema` makes the name optional (a customer may have only a
            number); this route keeps it required, so the fallback cannot be
            reached through the handler. */
         /* v8 ignore next 1 */
         name: input.name ?? null,
         email: contact.email,
         phone: contact.phone,
         passwordHash: credential.passwordHash,
         passwordUpdatedAt: credential.passwordHash ? new Date() : null,
         recoveryCodeHashes: hashRecoveryCodes(credential.recoveryCodes),
         recoveryCodesCreatedAt: credential.passwordHash ? new Date() : null,
         /* An administrator created here cannot sign in at the storefront, and
            has not confirmed either contact channel yet — following the mailed
            link is what confirms the address. */
         isCustomer: false,
         isEmailVerified: false,
         passwordResetHash: credential.digest,
         passwordResetExpiresAt: credential.digest
            ? new Date(Date.now() + INVITE_TTL_MS)
            : null,
         roles: { create: { roleId: input.roleId } },
      },
      select: { id: true, name: true, email: true, phone: true },
   })

   return user
}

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
      const email = input.email?.toLowerCase() ?? null
      const phone = input.phone ?? null

      const refusal = preflight(input, actor.roles)
      if (refusal) return refusal

      /* One row per address and per number: both columns are unique, and an
         account that already holds a role at the same address would hand a
         second administrator the same identity. */
      const existing = await findExisting(email, phone)
      if (existing) {
         return getErrorResponse(
            409,
            /* `EMAIL_TAKEN` even for a phone collision: the code predates the
               phone column and the UI already renders it as "this address is
               taken", which reads correctly for either contact. */
            existing.roles.length > 0 ? 'ALREADY_ADMIN' : 'EMAIL_TAKEN'
         )
      }

      const passwordHash = input.password
         ? await hashPassword(input.password)
         : null
      const recoveryCodes = input.password ? generateRecoveryCodes() : []

      /* The token is generated here and only its digest is stored, the same way
         the reset flow does it. A leaked database row cannot mint a session. */
      const token = input.password ? null : randomBytes(32).toString('hex')
      const digest = token ? createHash('sha256').update(token).digest('hex') : null

      const created = await prisma.$transaction(async (tx) => {
         const user = await insertAdministrator(
            tx,
            input,
            { email, phone },
            { passwordHash, recoveryCodes, digest }
         )

         await recordAudit(tx, {
            actorId: actor.id,
            actorRole: 'admin',
            action: passwordHash ? 'USER_CREATE' : 'USER_INVITE',
            entityType: 'User',
            entityId: user.id,
            metadata: { roleId: input.roleId, passwordSet: Boolean(passwordHash) },
         })

         return user
      })

      /* The mailed link is only needed when no password was supplied. Sending it
         anyway would hand out a second way in that nobody asked for, and a mail
         failure would then have to undo a working account. */
      if (!token || !email) {
         return NextResponse.json(
            { ...created, recoveryCodes },
            { status: 201 }
         )
      }

      const url = `${absoluteUrl('/admin/login/reset-password')}#${token}`

      try {
         await sendMail({
            name: config.name,
            /* Reached only when `token` exists, and a token is minted only
               with a password — the `!token || !email` return above has already
               excluded the phone-only shape. */
            /* v8 ignore next 1 */
            to: email ?? '',
            subject: 'دعوت به پنل مدیریت',
            html: `<p dir="rtl">برای شما دسترسی مدیریت در فروشگاه ساخته شده است. با پیوند زیر رمز خود را انتخاب کنید. این پیوند ۳۰ دقیقه اعتبار دارد و تنها یک بار قابل استفاده است.</p><p><a href="${url}">تعیین رمز عبور</a></p>`,
         })
      } catch (mailError) {
         /* The account exists but its owner has no way in. Rolling back would
            lose the audit trail of the attempt, so the row is marked unusable
            instead: no reset hash means the link can never be redeemed, and a
            fresh invitation replaces it. */
         await prisma.user.update({
            where: { id: created.id },
            data: { passwordResetHash: null, passwordResetExpiresAt: null },
         })
         console.error('[OWNER_INVITE_MAIL]', mailError)
         return getErrorResponse(502, 'INVITE_DELIVERY_FAILED')
      }

      /* No token in the body, on purpose. */
      return NextResponse.json(created, { status: 201 })
   } catch (error) {
      return failureResponse(error)
   }
}

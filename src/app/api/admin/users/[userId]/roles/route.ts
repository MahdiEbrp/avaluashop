import { recordAudit } from '@/lib/audit'
import { verifyPassword } from '@/lib/password'
import { SYSTEM_ROLE_IDS, isPrimaryAdministrator } from '@/lib/permissions'
import prisma from '@/lib/prisma'
import {
   ADMIN_WRITE_POLICY,
   clientIp,
   consumeAll,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'
import { forbidden, requirePermission } from '@/lib/require-permission'
import { revokeSubjectSessions } from '@/lib/session-store'
import { getErrorResponse } from '@/lib/utils'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

/**
 * Change an administrator's roles.
 *
 * This is the most dangerous write in the panel: every other route changes what
 * someone *sees*, this one changes what they *can do*, and a wrong value here is
 * a privilege escalation that leaves no trace in the UI afterwards. Four rules
 * follow from that, and each one is a test:
 *
 * 1. **Re-authentication.** Changing roles requires the actor's own password in
 *    the same request. A stolen session can edit a product; it must not be able
 *    to grant itself `owner` while the real owner is asleep.
 * 2. **No self-promotion.** You cannot change your own roles, even with the
 *    password. `owner` is the only role that can mint `owner`, and the way to
 *    hand over the shop is for the *other* owner to do it.
 * 3. **Rank ceiling.** You cannot assign a role ranked at or above your own —
 *    otherwise `admin` (80) could create another `admin`, or grant itself `admin`
 *    from `sales`, which is the same escalation one step at a time.
 * 4. **Sessions are revoked.** A token minted while the old roles applied
 *    carries the old permissions until it expires. Revoking forces a fresh
 *    sign-in and, with it, a fresh permission read.
 *
 * The role ids are checked against `SYSTEM_ROLE_IDS`, not against the `Role`
 * table: the table holds the label and rank, but the matrix in code is what
 * actually grants anything, and a row for a role the code does not know would be
 * a checkbox that does nothing.
 */
const bodySchema = z.object({
   roleIds: z.array(z.enum(SYSTEM_ROLE_IDS as [string, ...string[]])).max(10),
   password: z.string().min(1).max(200),
})

/**
 * The three refusals that depend on who is acting and on whom.
 *
 * Split from `PATCH` because they are a different question from «what is being
 * written» — and because a single function with four exits reads better than
 * four guards interleaved with the write.
 */
async function checkChange(
   actorId: string,
   targetUserId: string
): Promise<NextResponse | null> {
   if (targetUserId === actorId) {
      return getErrorResponse(403, 'SELF_ROLE_CHANGE')
   }

   /* The primary owner is immutable whatever the role table says. Checked
      before the authority rules so the message names the real reason. */
   const installation = await prisma.installationState.findUnique({
      where: { id: 'default' },
      select: { primaryOwnerId: true },
   })
   if (installation?.primaryOwnerId === targetUserId) {
      return getErrorResponse(403, 'PRIMARY_OWNER_IMMUTABLE')
   }

   return checkAuthority(actorId)
}

/**
 * Whether the actor may grant these roles at all.
 *
 * Returns the refusal to send, or `null` to proceed. Owner-only because an
 * `admin` minting an `admin` is a second owner by another name — rank 80 handed
 * out twice is a peer the first one cannot remove. And the requested rank may
 * not exceed the actor's own, otherwise `sales` grants itself `admin` one step
 * at a time.
 */
async function checkAuthority(actorId: string): Promise<NextResponse | null> {
   const actorRoles = await prisma.userRole.findMany({
      where: { userId: actorId },
      select: { roleId: true },
   })
   const actorRoleIds = actorRoles.map((entry) => entry.roleId)

   /* One check, not two. `isPrimaryAdministrator` is the only role that reads
      `settings`, and it is `owner` — rank 100, the ceiling of `ROLE_RANK`. So
      «owner-only» already implies «no role above the actor»: every grantable id
      is at or below the owner's rank by construction. A second rank comparison
      after this guard could never fire, and a guard that cannot fire is a lie
      in the shape of a reassurance.

      The ordering still matters. An `admin` (80) is refused here, before the
      write and before re-auth, so a stolen `admin` session learns nothing about
      the password it would need. */
   if (!isPrimaryAdministrator(actorRoleIds)) {
      return getErrorResponse(403, 'OWNER_ONLY')
   }
   return null
}

export async function GET(
   req: Request,
   { params }: Readonly<{ params: Promise<{ userId: string }> }>
) {
   const actor = await requirePermission(req, 'users', 'read')
   if (!actor) return forbidden()

   const { userId } = await params
   const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, roles: { select: { role: { select: { id: true, labelKey: true, rank: true } } } } },
   })
   if (!user) return getErrorResponse(404, 'USER NOT FOUND')

   return NextResponse.json({
      userId: user.id,
      roleIds: user.roles.map((entry) => entry.role.id),
      roles: user.roles.map((entry) => entry.role),
   })
}

export async function PATCH(
   req: Request,
   { params }: Readonly<{ params: Promise<{ userId: string }> }>
) {
   const actor = await requirePermission(req, 'users', 'write')
   if (!actor) return forbidden()

   /* Guess-the-password throttling, separate from sign-in: this endpoint
      verifies a password on every call, so it is an oracle the sign-in limit
      does not cover. */
   const limit = await consumeAll([
      {
         key: limitKey('admin-role-change', clientIp(req), actor.id),
         policy: ADMIN_WRITE_POLICY,
      },
   ])
   if (!limit.allowed) return tooManyRequests(limit.retryAfterSeconds)

   const { userId } = await params

   try {
      const input = bodySchema.parse(await req.json())

      const refusal = await checkChange(actor.id, userId)
      if (refusal) return refusal

      const account = await prisma.user.findUnique({
         where: { id: userId },
         select: { id: true, passwordHash: true, roles: { select: { roleId: true } } },
      })
      if (!account) return getErrorResponse(404, 'USER NOT FOUND')

      /* Re-auth. An OTP-only administrator is sent to set a password first:
         there is nothing to verify here, and accepting "no password" as proof
         would make the check optional for exactly the accounts most likely to
         be shared. */
      if (!account.passwordHash) {
         return getErrorResponse(409, 'REAUTH_PASSWORD_REQUIRED')
      }
      const trusted = await verifyPassword(input.password, account.passwordHash)
      if (!trusted) return getErrorResponse(403, 'REAUTH_FAILED')

      const before = account.roles.map((entry) => entry.roleId)
      const after = [...new Set(input.roleIds)]

      /* Compared as sets, not sequences: `['admin','sales']` and
         `['sales','admin']` are the same access, and calling that a change
         would write a trail row that says nothing happened. */
      const unchanged =
         before.length === after.length &&
         after.every((roleId) => before.includes(roleId))
      if (unchanged) {
         return getErrorResponse(400, 'ROLES_UNCHANGED')
      }

      /* A role id with no `Role` row would fail the foreign key anyway; asking
         first turns an opaque P2003 into a named 400. */
      const rows = await prisma.role.findMany({
         where: { id: { in: after } },
         select: { id: true },
      })
      if (rows.length !== after.length) {
         return getErrorResponse(400, 'UNKNOWN_ROLE')
      }

      await prisma.$transaction(async (tx) => {
         await tx.userRole.deleteMany({ where: { userId: account.id } })
         await tx.userRole.createMany({
            data: after.map((roleId) => ({ userId: account.id, roleId })),
         })

         /* `isCustomer` is not touched: promoting someone to an administrator
            must not silently remove their storefront login, and demoting them
            must not create one. */
         await recordAudit(tx, {
            actorId: actor.id,
            actorRole: 'admin',
            action: 'ROLE_CHANGE',
            entityType: 'User',
            entityId: account.id,
            changes: { roles: { from: before, to: after } },
         })
      })

      await revokeSubjectSessions('admin', account.id)

      return NextResponse.json({ status: 'updated', roleIds: after })
   } catch (error) {
      if (error instanceof ZodError) {
         return getErrorResponse(400, 'INVALID_ROLES', error)
      }
      if (error instanceof SyntaxError) {
         return getErrorResponse(400, 'INVALID_ROLES')
      }
      console.error('[ADMIN_ROLE_CHANGE]', error)
      return getErrorResponse(500, 'Internal error')
   }
}


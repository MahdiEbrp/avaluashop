import { recordAudit } from '@/lib/audit'
import prisma from '@/lib/prisma'
import { forbidden, requirePermission } from '@/lib/require-permission'
import { revokeSubjectSessions } from '@/lib/session-store'
import { getErrorResponse } from '@/lib/utils'
import { NextResponse } from 'next/server'

/**
 * «خروج از همهٔ دستگاه‌ها» for one account.
 *
 * `revokeSubjectSessions` is a single blocklist key, so this is one write: every
 * token issued for that subject before `now` stops being accepted. It is the
 * one session control the panel can offer — a *list* of sessions would need an
 * index built at sign-in and swept at expiry (checklist P6.1, still blocked),
 * and inventing that here would be a different, larger change.
 *
 * Two callers:
 *
 * - An administrator resetting a customer's access after a support call.
 * - An administrator doing it to their own account, which is what «خروج از
 *   همه» means on the security tab. Revoking your own sessions signs you out on
 *   the next request, and that is the intent — the current device included.
 *
 * Guarded on `users` write, and an administrator cannot revoke the sessions of
 * an account ranked above themselves: a `admin` must not be able to knock the
 * `owner` offline.
 */
export async function POST(
   req: Request,
   { params }: Readonly<{ params: Promise<{ userId: string }> }>
) {
   const actor = await requirePermission(req, 'users', 'write')
   if (!actor) return forbidden()

   const { userId } = await params

   try {
      const target = await prisma.user.findUnique({
         where: { id: userId },
         select: {
            id: true,
            isCustomer: true,
            roles: { select: { role: { select: { rank: true } } } },
         },
      })
      if (!target) return getErrorResponse(404, 'USER NOT FOUND')

      /* A customer has no sessions to revoke in the admin namespace — their
         storefront session lives under a different subject role. Answering 409
         rather than silently doing nothing keeps the button honest. */
      if (target.roles.length === 0) {
         return getErrorResponse(409, 'NOT_AN_ADMINISTRATOR')
      }

      const actorRank = await prisma.userRole.findMany({
         where: { userId: actor.id },
         select: { role: { select: { rank: true } } },
      })
      const highest = Math.max(
         0,
         ...actorRank.map((entry) => entry.role.rank)
      )
      const targetRank = Math.max(
         ...target.roles.map((entry) => entry.role.rank)
      )
      /* Own account is always allowed, even when ranks are equal. */
      if (target.id !== actor.id && targetRank >= highest) {
         return getErrorResponse(403, 'RANK_TOO_HIGH')
      }

      await prisma.$transaction(async (tx) => {
         await recordAudit(tx, {
            actorId: actor.id,
            actorRole: 'admin',
            action: 'SESSIONS_REVOKE',
            entityType: 'User',
            entityId: target.id,
            metadata: { self: target.id === actor.id },
         })
      })

      await revokeSubjectSessions('admin', target.id)

      /* The caller's own token is one of the revoked ones; the client is
         expected to send them to the sign-in page next. */
      return NextResponse.json({
         status: 'revoked',
         self: target.id === actor.id,
      })
   } catch (error) {
      console.error('[ADMIN_REVOKE_SESSIONS]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

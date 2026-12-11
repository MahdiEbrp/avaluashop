import { recordAudit } from '@/lib/audit'
import prisma from '@/lib/prisma'
import { forbidden, requirePermission } from '@/lib/require-permission'
import { revokeSubjectSessions } from '@/lib/session-store'
import { getErrorResponse } from '@/lib/utils'
import { NextResponse } from 'next/server'
import { z } from 'zod'

/**
 * Bulk actions on the users table.
 *
 * Three actions, and the list is short on purpose. Every one of them is a single
 * boolean per account and means the same thing for every selected row. Anything
 * that needs a per-account decision — merging two records, changing someone's
 * roles — is N decisions wearing a checkbox, and doing them behind one click is
 * how the wrong account gets banned.
 *
 * Two rules the shape of this route is built around:
 *
 * 1. **Banned is reversible; deleted is not.** There is no bulk delete. A
 *    mis-clicked ban is one more click; a mis-clicked delete of forty customers
 *    is a restore from backup, if there is one. The single-account route keeps
 *    delete for the case where an operator has looked at the row.
 * 2. **The count must mean "changed".** `updateMany` reports rows matched, not
 *    rows that needed the change, so the ids are resolved first and only the
 *    ones whose flag actually flips are written and audited. Telling an operator
 *    «۴۰ بسته شد» when thirty were already banned is a lie they will act on.
 */
export const BULK_LIMIT = 100

const bulkSchema = z.object({
   ids: z
      .array(z.string().min(1))
      .min(1)
      .max(BULK_LIMIT),
   action: z.enum(['ban', 'unban', 'verify']),
})

/** What each action writes, and which flag it reads to decide «changed». */
const ACTIONS = {
   ban: { field: 'isBanned', value: true, audit: 'USER_BAN' },
   unban: { field: 'isBanned', value: false, audit: 'USER_UNBAN' },
   /* «تأیید دستی» — an operator vouching for an address or a number after
      checking it another way. Both flags move together because the panel has no
      way to say which one was checked, and a half-verified account is a state
      the rest of the code does not model. */
   verify: { field: 'isEmailVerified', value: true, audit: 'USER_UPDATE' },
} as const

export async function POST(req: Request) {
   const actor = await requirePermission(req, 'users', 'write')
   if (!actor) return forbidden()

   let body: unknown
   try {
      body = await req.json()
   } catch {
      return getErrorResponse(400, 'INVALID_BULK_REQUEST')
   }

   const parsed = bulkSchema.safeParse(body)
   if (!parsed.success) return getErrorResponse(400, 'INVALID_BULK_REQUEST')

   const { ids, action } = parsed.data
   const config = ACTIONS[action]

   try {
      const unique = [...new Set(ids)]

      const existing = await prisma.user.findMany({
         where: { id: { in: unique } },
         select: { id: true, isBanned: true, isEmailVerified: true },
      })

      /* Only the rows whose flag actually moves. A row that is already in the
         requested state is not an error; counting it as changed would be. */
      const changing = existing.filter((row) => row[config.field] !== config.value)

      if (changing.length === 0) {
         return NextResponse.json({ changed: 0, skipped: existing.length })
      }

      const changedIds = changing.map((row) => row.id)

      await prisma.$transaction(async (tx) => {
         await tx.user.updateMany({
            where: { id: { in: changedIds } },
            data:
               action === 'verify'
                  ? { isEmailVerified: true, isPhoneVerified: true }
                  : { isBanned: config.value },
         })

         /* One audit row per account, not one for the batch: an investigation
            asks «when was *this* account banned», and a row naming forty ids
            cannot answer that without a join the trail does not support. */
         for (const id of changedIds) {
            await recordAudit(tx, {
               actorId: actor.id,
               actorRole: 'admin',
               action: config.audit,
               entityType: 'User',
               entityId: id,
               metadata: { bulk: true, action },
            })
         }
      })

      /* A ban has to take effect now, not when the token expires. Verification
         does not touch sessions. */
      if (action !== 'verify') {
         await Promise.all(
            changedIds.map((id) => revokeSubjectSessions('admin', id))
         )
      }

      return NextResponse.json({
         changed: changedIds.length,
         skipped: existing.length - changedIds.length,
      })
   } catch (error) {
      console.error('[ADMIN_USERS_BULK]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

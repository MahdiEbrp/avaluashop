import { parseUsersQuery, usersListArgs } from '@/lib/admin/users'
import prisma from '@/lib/prisma'
import {
   ADMIN_WRITE_POLICY,
   clientIp,
   consumeAll,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'
import { forbidden, requirePermission } from '@/lib/require-permission'
import { NextResponse } from 'next/server'

/**
 * The users CSV for the *current filter*, not the current page.
 *
 * Same shape as the products export, and deliberately so: the `where` comes
 * from the same builder the table's count uses, so the file and the «خروجی (۱۲۴
 * مورد)» label cannot disagree.
 *
 * Two things are different here.
 *
 * **The quota is explicit.** `checkMutationRateLimit` only covers methods that
 * change something, and a `GET` that serialises every account is not read-only
 * in cost. It does not mutate, but a table scan of `User` on a shared database
 * is the kind of thing worth a limit. `ADMIN_WRITE_POLICY` is reused by name
 * because it is "an expensive administrator action", which is what this is.
 *
 * **No password material, ever.** The select is the list's select: id, name,
 * contact, flags, order count, roles. Nothing that could reconstruct a login.
 */
const HEADERS = [
   'id',
   'name',
   'email',
   'phone',
   'type',
   'status',
   'joinedAt',
   'orders',
   'roles',
] as const

/** A file bigger than this is a timeout, not a spreadsheet. */
const MAX_EXPORT_ROWS = 5000

/* Call sites coalesce the optional fields to `''` before they get here, so
   this only ever quotes and escapes. */
function csvCell(value: string | number | boolean | null | undefined): string {
   const text = value === null || value === undefined ? '' : String(value)
   return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export async function GET(req: Request) {
   const actor = await requirePermission(req, 'users', 'read')
   if (!actor) return forbidden()

   const limit = await consumeAll([
      {
         key: limitKey('users-export', clientIp(req), actor.id),
         policy: ADMIN_WRITE_POLICY,
      },
   ])
   if (!limit.allowed) return tooManyRequests(limit.retryAfterSeconds)

   const url = new URL(req.url)
   const query = parseUsersQuery(
      Object.fromEntries(url.searchParams.entries())
   )
   const args = usersListArgs(query)

   try {
      const [total, users] = await Promise.all([
         prisma.user.count({ where: args.where }),
         prisma.user.findMany({
            ...args,
            /* The export is the whole list, not one page. */
            skip: 0,
            take: MAX_EXPORT_ROWS,
         }),
      ])

      const lines = [HEADERS.join(',')]

      for (const user of users) {
         const isAdmin = user.roles.length > 0
         /* The same precedence the table uses: banned beats unverified. Written
            as statements rather than a nested ternary so the rule is visible. */
         const verified = user.isEmailVerified || user.isPhoneVerified
         let status = 'unverified'
         if (verified) status = 'active'
         if (user.isBanned) status = 'banned'

         lines.push(
            [
               user.id,
               user.name,
               user.email,
               user.phone,
               isAdmin ? 'admin' : 'customer',
               status,
               user.createdAt.toISOString().slice(0, 10),
               user._count.orders,
               user.roles.map((entry) => entry.role.id).join(' '),
            ]
               .map((cell) => csvCell(cell))
               .join(',')
         )
      }

      /* A BOM, because Excel on Windows reads a BOM-less UTF-8 file as the
         system codepage and turns every Persian name into mojibake. */
      const body = `\uFEFF${lines.join('\r\n')}`

      return new NextResponse(body, {
         headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="users.csv"',
            'X-Total-Count': String(total),
            'X-Exported-Count': String(users.length),
            'Cache-Control': 'no-store',
         },
      })
   } catch (error) {
      console.error('users export failed', error)
      return NextResponse.json({ message: 'EXPORT_FAILED' }, { status: 500 })
   }
}

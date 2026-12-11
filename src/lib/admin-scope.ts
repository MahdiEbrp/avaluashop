import prisma from '@/lib/prisma'

/**
 * The "is this account an administrator?" predicate, in one place.
 *
 * Before `Owner` merged into `User`, the answer was implicit: an administrator
 * was a row in a table that held nothing but administrators. Now the table holds
 * customers too, so every place that used to read `prisma.owner.*` has to ask
 * the question explicitly — and asking it in ten files with five different
 * spellings is how one of them ends up not asking.
 *
 * An administrator is a user with at least one row in `UserRole`. The seeded
 * `customer` role does not exist, and a customer has no rows at all, so
 * "has roles" and "is an administrator" are the same condition. `isCustomer` is
 * deliberately *not* part of it: it answers a different question (may this
 * person use the storefront OTP door), and an owner invited by the install
 * wizard is `isCustomer: false` while a promoted customer keeps whatever value
 * they had.
 */

/**
 * Prisma filter that matches administrators only.
 *
 * Shaped for `where`, so it composes with the caller's own conditions:
 *
 * ```ts
 * await prisma.user.findFirst({ where: { email, ...adminOnly() } })
 * ```
 *
 * Without it, an administrator email lookup against `User` matches a customer
 * with the same address — which would hand the admin OTP door, or the admin
 * password door, to whoever owns that customer row.
 */
export function adminOnly() {
   return { roles: { some: {} } } as const
}

/** True when `userId` holds at least one role. */
export async function isAdministrator(userId: string): Promise<boolean> {
   try {
      const count = await prisma.userRole.count({ where: { userId } })
      return count > 0
   } catch {
      /* A database that cannot answer is not a yes. */
      return false
   }
}

/**
 * The role ids `userId` holds, read from `UserRole`.
 *
 * A server component cannot call `requirePermission(req, …)` — it has no
 * `Request` — so a page narrows its own UI with this and `hasPermission`
 * instead. That is presentation only: the route behind every action repeats the
 * check, because a hidden button is not a permission.
 */
export async function rolesOf(userId: string): Promise<string[]> {
   try {
      const rows = await prisma.userRole.findMany({
         where: { userId },
         select: { roleId: true },
      })
      return rows.map((row) => row.roleId)
   } catch {
      /* No roles is the safe answer: the page renders less, not more. */
      return []
   }
}

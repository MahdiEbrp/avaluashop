import prisma from '@/lib/prisma'

/**
 * Display name and email for the sidebar's account card.
 *
 * The admin session is a `User` row that holds at least one role; the JWT
 * carries only `sub`/`role`, so this is the one database read the shell needs.
 *
 * `name` and `email` are both nullable on `User` (`email` more so than on the
 * old `Owner` table, where it was required), so the return type is
 * `string | null` for both. The sidebar only needs to know whether each one
 * exists.
 *
 * It fails soft: if the lookup throws, the sidebar shows the panel title
 * instead of a name. A decorative label is not worth a page-level error
 * boundary.
 */
export async function getSessionUserForLayout(
   sub: string | undefined
): Promise<{ name: string | null; email: string | null }> {
   if (!sub) return { name: null, email: null }

   try {
      const user = await prisma.user.findUnique({
         where: { id: sub },
         select: { name: true, email: true },
      })
      return { name: user?.name ?? null, email: user?.email ?? null }
   } catch {
      return { name: null, email: null }
   }
}

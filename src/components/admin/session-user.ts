import prisma from '@/lib/prisma'

/**
 * Display name and email for the sidebar's account card.
 *
 * The admin session is an `Owner` row; the JWT carries only `sub`/`role`, so
 * this is the one database read the shell needs.
 *
 * `email` is non-null in the schema and `name` is nullable, so the return type
 * mirrors that exactly rather than widening both to `string | undefined` — the
 * sidebar only needs to know whether each one exists.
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
      const owner = await prisma.owner.findUnique({
         where: { id: sub },
         select: { name: true, email: true },
      })
      return { name: owner?.name ?? null, email: owner?.email ?? null }
   } catch {
      return { name: null, email: null }
   }
}

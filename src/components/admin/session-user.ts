import prisma from '@/lib/prisma'

/**
 * Display name and email for the sidebar's account card.
 *
 * The admin session is an `Owner` row; the JWT carries only `sub`/`role`, so
 * this is the one database read the shell needs. It fails soft — if the lookup
 * throws the sidebar simply shows the panel title instead of a name, which is
 * better than a page-level error boundary for a decorative label.
 */
export async function getSessionUserForLayout(
   sub: string | undefined
): Promise<{ name?: string; email?: string }> {
   if (!sub) return {}

   try {
      const owner = await prisma.owner.findUnique({
         where: { id: sub },
         select: { name: true, email: true },
      })
      return { name: owner?.name ?? undefined, email: owner?.email ?? undefined }
   } catch {
      return {}
   }
}

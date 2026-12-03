import prisma from '@/lib/prisma'

/**
 * True when moving `categoryId` under `newParentId` would create a cycle.
 * Walks up the ancestors of the proposed parent; if the category being moved
 * appears in that chain, the subtree would swallow its own ancestor.
 */
export async function wouldCreateCycle(
   categoryId: string,
   newParentId: string | null
): Promise<boolean> {
   if (newParentId === null) return false
   if (newParentId === categoryId) return true

   const chain = new Set<string>()
   let current: string | null = newParentId
   while (current) {
      if (chain.has(current)) return true
      chain.add(current)
      if (current === categoryId) return true
      const row: { parentId: string | null } | null =
         await prisma.category.findUnique({
            where: { id: current },
            select: { parentId: true },
         })
      current = row?.parentId ?? null
   }
   return false
}

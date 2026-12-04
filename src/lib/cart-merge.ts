import prisma from '@/lib/prisma'
import { z } from 'zod'

/**
 * Guest carts live in `localStorage` and are handed to the server exactly once,
 * on the OTP verify call that turns the guest into a signed-in user. That
 * payload is fully attacker-controlled, so nothing below trusts it:
 *
 *   - the shape is validated (a tampered `count: "DROP"` is dropped, not 500d)
 *   - at most `MAX_LINES` lines survive, so a 10 MB body cannot fan out
 *   - product ids AND variant ids are checked against the catalogue in single
 *     queries, so an unknown id can never trip a foreign-key error and a
 *     variant of one product can never be attached to another
 *   - every surviving line is written in a bounded number of statements
 */
export const MAX_LINES = 50
export const MAX_COUNT = 99

const guestLine = z.object({
   productId: z.string().min(1).max(64),
   count: z.coerce.number().int().min(1).max(MAX_COUNT),
   variantId: z.string().min(1).max(64).nullish(),
})

export interface CartLine {
   productId: string
   count: number
   variantId: string | null
}

/**
 * Normalises an untrusted guest cart into at most `MAX_LINES` lines, summing
 * duplicate (productId, variantId) pairs and clamping the total per line to
 * `MAX_COUNT`. Anything that does not parse is discarded rather than rejected:
 * a broken localStorage entry must never block a login.
 */
export function parseGuestCart(raw: unknown): CartLine[] {
   const items = z
      .object({ items: z.array(z.unknown()).max(500).default([]) })
      .safeParse(raw)

   if (!items.success) return []

   const merged = new Map<string, CartLine>()

   for (const item of items.data.items.slice(0, MAX_LINES * 4)) {
      const line = guestLine.safeParse(item)

      if (!line.success) continue

      const variantId = line.data.variantId ?? null
      const key = `${line.data.productId}\u0000${variantId ?? ''}`
      const existing = merged.get(key)
      const next = (existing?.count ?? 0) + line.data.count

      merged.set(key, {
         productId: line.data.productId,
         variantId,
         count: Math.min(next, MAX_COUNT),
      })
   }

   return [...merged.values()].slice(0, MAX_LINES)
}

/**
 * Folds the guest cart into the signed-in user's cart.
 *
 * Returns the number of lines actually written. The merge adds up: two of a
 * thing as a guest plus one already in the account is three, not two.
 *
 * A compound-unique upsert cannot be used for the write: Prisma rejects
 * `variantId: null` in unique `where` clauses, and variant-less products are
 * the common case. Instead the existing lines for the touched products are
 * read once, merged in memory, then rewritten with one deleteMany + one
 * createMany.
 */
export async function mergeGuestCart(
   userId: string,
   lines: CartLine[]
): Promise<number> {
   if (lines.length === 0) return 0

   const productIds = [...new Set(lines.map((line) => line.productId))]
   /* flatMap keeps the `string | null` → `string` narrowing that
      `.filter(Boolean)` would lose. */
   const variantIds = [
      ...new Set(
         lines.flatMap((line) => (line.variantId ? [line.variantId] : []))
      ),
   ]

   const [availableProducts, availableVariants, existingItems] =
      await Promise.all([
         prisma.product.findMany({
            where: { id: { in: productIds }, isAvailable: true },
            select: { id: true },
         }),
         variantIds.length > 0
            ? prisma.productVariant.findMany({
                 where: { id: { in: variantIds }, isAvailable: true },
                 select: { id: true, productId: true },
              })
            : Promise.resolve([]),
         prisma.cartItem.findMany({
            where: { cartId: userId, productId: { in: productIds } },
            select: { productId: true, variantId: true, count: true },
         }),
      ])

   const buyable = new Set(availableProducts.map((product) => product.id))
   /* A variant only survives when it exists, is on sale AND belongs to the
      product on the same line — a forged variantId from another product dies
      here instead of corrupting the cart. */
   const variantOwner = new Map(
      availableVariants.map((variant) => [variant.id, variant.productId])
   )

   const writable = lines.filter(
      (line) =>
         buyable.has(line.productId) &&
         (!line.variantId ||
       variantOwner.get(line.variantId) === line.productId)
   )

   if (writable.length === 0) return 0

   /* Merge guest lines onto existing account lines (same product+variant). */
   const merged = new Map<string, CartLine>()
   for (const item of existingItems) {
      const key = `${item.productId}\u0000${item.variantId ?? ''}`
      merged.set(key, {
         productId: item.productId,
         variantId: item.variantId,
         count: item.count,
      })
   }
   for (const line of writable) {
      const key = `${line.productId}\u0000${line.variantId ?? ''}`
      const existing = merged.get(key)
      const next = (existing?.count ?? 0) + line.count
      merged.set(key, {
         productId: line.productId,
         variantId: line.variantId,
         count: Math.min(next, MAX_COUNT),
      })
   }

   await prisma.cart.upsert({
      where: { userId },
      create: { user: { connect: { id: userId } } },
      update: {},
   })

   await prisma.$transaction([
      prisma.cartItem.deleteMany({
         where: { cartId: userId, productId: { in: productIds } },
      }),
      prisma.cartItem.createMany({
         data: [...merged.values()].map((line) => ({
            cartId: userId,
            productId: line.productId,
            variantId: line.variantId,
            count: line.count,
         })),
      }),
   ])

   return merged.size
}
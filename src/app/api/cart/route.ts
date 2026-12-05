import prisma from '@/lib/prisma'
import { shapeCartForClient } from '@/lib/cart'
import { isProductSellable } from '@/lib/variants'
import { rejectBannedUser } from '@/lib/user-guard'
import { getErrorResponse } from '@/lib/utils'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

/**
 * The cart is keyed off `X-USER-ID`, which `proxy.ts` derives from the signed
 * session cookie — a client cannot forge it.
 *
 * Everything else in the body is attacker-controlled, so it is validated here:
 * a `count` of `"drop"`, a negative number, a 4 MB `productId` or a body that
 * is not JSON all end up as a 400 instead of a Prisma 500.
 *
 * `variantId` is optional (products without variants stay productId-only) but
 * when present it MUST belong to the product and be available — a forged id
 * from another product is a 404, never a silent mismatch.
 */
const cartLine = z.object({
   productId: z.string().min(1).max(64),
   count: z.coerce.number().int().min(0).max(99),
   variantId: z.string().min(1).max(64).nullish(),
})

/**
 * `ProductVariant` has no title column: the client-facing snapshot derives the
 * «مشکی / ۲۵۶GB» label from the linked option values, so the include pulls
 * them along and `shapeCartForClient` folds them into `variant.title`.
 */
const cartVariantInclude = {
   include: {
      optionValues: {
         include: { optionValue: { select: { value: true } } },
      },
   },
} as const

const cartInclude = {
   items: {
      include: {
         product: {
            include: {
               brand: true,
               categories: true,
            },
         },
         variant: cartVariantInclude,
      },
   },
} as const

function unauthorized() {
   return getErrorResponse(401, 'UNAUTHORIZED')
}

/**
 * A variant must exist, belong to THIS product and be on sale. Stock is
 * deliberately NOT checked here: the checkout transaction is the single place
 * where stock is authoritative, matching how product-level lines behave.
 */
function findSellableVariant(productId: string, variantId: string) {
   return prisma.productVariant.findFirst({
      where: { id: variantId, productId, isAvailable: true },
      select: { id: true },
   })
}

/**
 * Write (or replace) one cart line. A compound-unique upsert is NOT usable:
 * Prisma rejects `variantId: null` in unique `where` clauses, and variant-less
 * products are the common case. `findFirst` maps `variantId: null` to
 * `IS NULL` correctly, and the DB's NULLS-NOT-DISTINCT unique index keeps
 * duplicates impossible even under a concurrent double-submit (P2002 →
 * re-read the winner and update it).
 */
async function writeCartLine(
   userId: string,
   productId: string,
   variantId: string | null,
   count: number
) {
   await prisma.cart.upsert({
      where: { userId },
      create: {
         user: { connect: { id: userId } },
         items: { create: { productId, count, variantId } },
      },
      update: {},
   })

   const existingItem = await prisma.cartItem.findFirst({
      where: { cartId: userId, productId, variantId },
      select: { id: true },
   })
   if (existingItem) {
      await prisma.cartItem.update({
         where: { id: existingItem.id },
         data: { count },
      })
      return
   }

   try {
      await prisma.cartItem.create({
         data: { cartId: userId, productId, variantId, count },
      })
   } catch (error) {
      const raced =
         typeof error === 'object' &&
         error !== null &&
         'code' in error &&
         error.code === 'P2002'
      if (!raced) throw error
      /* Lost the race with a parallel submit — update instead. */
      const winner = await prisma.cartItem.findFirst({
         where: { cartId: userId, productId, variantId },
         select: { id: true },
      })
      if (winner) {
         await prisma.cartItem.update({
            where: { id: winner.id },
            data: { count },
         })
      }
   }
}

export async function GET(req: Request) {
   const userId = req.headers.get('X-USER-ID')

   if (!userId) return unauthorized()

   try {
      /* `findUnique`, not `findUniqueOrThrow`: a signed-in visitor who has never
         added a product has no cart row yet, and that is a normal empty cart,
         not a 500. */
      const cart = await prisma.cart.findUnique({
         where: { userId },
         include: cartInclude,
      })

      return NextResponse.json(shapeCartForClient(cart) ?? { userId, items: [] })
   } catch (error) {
      console.error('[GET_CART]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

export async function POST(req: Request) {
   const userId = req.headers.get('X-USER-ID')

   if (!userId) return unauthorized()

   try {
      const banned = await rejectBannedUser(userId)
      if (banned) return banned

      const line = cartLine.parse(await req.json())
      const { productId, count } = line
      /* Normalise `undefined` → `null` so the compound unique key below always
         has all three fields (and variant-less lines stay one row per product). */
      const variantId = line.variantId ?? null

      if (count < 1) {
         /* Removing something that is not there is a no-op, not an error —
            `deleteMany` cannot throw P2025 the way `delete` can. */
         await prisma.cartItem.deleteMany({
            where: { cartId: userId, productId, variantId },
         })
      } else {
         /* `status` is fetched, not filtered: a DRAFT/ARCHIVED product has to
            read as "not available" rather than being silently treated as
            missing, and the shared predicate keeps this gate identical to the
            one the checkout uses. */
         const product = await prisma.product.findFirst({
            where: { id: productId },
            select: { id: true, isAvailable: true, status: true },
         })

         if (!product || !isProductSellable(product)) {
            return getErrorResponse(404, 'PRODUCT NOT AVAILABLE')
         }

         if (variantId) {
            const variant = await findSellableVariant(productId, variantId)
            if (!variant) {
               return getErrorResponse(404, 'VARIANT NOT AVAILABLE')
            }
         }

         await writeCartLine(userId, productId, variantId, count)
      }

      const cart = await prisma.cart.findUnique({
         where: { userId },
         include: {
            items: {
               include: {
                  product: true,
                  variant: cartVariantInclude,
               },
            },
         },
      })

      return NextResponse.json(shapeCartForClient(cart) ?? { userId, items: [] })
   } catch (error) {
      if (error instanceof ZodError) {
         return getErrorResponse(400, 'INVALID CART LINE', error)
      }

      console.error('[POST_CART]', error)
      return getErrorResponse(500, 'Internal error')
   }
}
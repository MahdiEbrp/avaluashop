import { CATALOG_TAG } from '@/lib/catalog'
import { mediaUrlSchema } from '@/lib/cloudinary'
import { MAX_TOMAN } from '@/lib/money'
import prisma from '@/lib/prisma'
import { adminId } from '@/lib/require-admin'
import { revalidateTag } from 'next/cache'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

interface RouteContext {
   params: Promise<{ productId: string; variantId: string }>
}

/**
 * `/api/admin/products/:id/variants/:variantId`
 *
 * PATCH  — edit ONE combination: price / discount / stock / SKU / image /
 *          sale status. Option-value links are NOT editable here (they
 *          belong to the variant matrix sync) — a historical variant keeps
 *          its combination so orders stay intact.
 * DELETE — remove a combination. Refused while order history references it
 *          (409 VARIANT_REFERENCED_BY_ORDERS); the matrix endpoint turns such
 *          variants into unsellable husks instead.
 */

const variantPatchSchema = z
   .object({
      sku: z.string().trim().min(1).max(60).nullish(),
      price: z.number().int().positive().max(MAX_TOMAN).nullish(),
      discount: z.number().int().min(0).max(MAX_TOMAN).nullish(),
      stock: z.number().int().min(0).max(1_000_000).optional(),
      image: mediaUrlSchema.nullish(),
      isAvailable: z.boolean().optional(),
   })
   .refine((value) => Object.keys(value).length > 0, {
      message: 'At least one field is required',
   })

function unauthorized() {
   return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })
}

/** Spread-safe update payload: only fields the client actually sent. */
function buildVariantUpdateData(input: z.infer<typeof variantPatchSchema>) {
   const data: Record<string, unknown> = {}
   if (input.sku !== undefined) data.sku = input.sku
   if (input.price !== undefined) data.price = input.price
   if (input.discount !== undefined) data.discount = input.discount
   if (input.stock !== undefined) data.stock = input.stock
   if (input.image !== undefined) data.image = input.image
   if (input.isAvailable !== undefined) data.isAvailable = input.isAvailable
   return data
}

export async function PATCH(req: Request, context: RouteContext) {
   if (!adminId(req)) return unauthorized()

   try {
      const { productId, variantId } = await context.params
      if (!productId || !variantId) {
         return NextResponse.json(
            { message: 'VARIANT_ID_REQUIRED' },
            { status: 400 }
         )
      }
      const input = variantPatchSchema.parse(await req.json())

      const existing = await prisma.productVariant.findFirst({
         where: { id: variantId, productId },
         /* `product.price` is needed for the inherited case below, so it has
            to come back with the variant. */
         select: {
            id: true,
            price: true,
            discount: true,
            product: { select: { price: true } },
         },
      })
      if (!existing) {
         return NextResponse.json(
            { message: 'VARIANT_NOT_FOUND' },
            { status: 404 }
         )
      }

      /* A NULL `price` does not mean "no price" — it means "inherit the
         product's". Judging only the pair that is present on the variant let
         `discount: 500` through on a product priced 100, because the old check
         bailed out on `price !== null`. Resolve the effective price first, the
         same way `resolveVariantSale` does at read time, and the comparison
         covers the inherited case too. */
      const price = input.price ?? existing.price ?? existing.product.price
      const discount = input.discount ?? existing.discount
      /* `price` cannot be null here: `Product.price` is NOT NULL, so the
         `??` chain always lands on a number. `discount` still can be — a
         variant may inherit the product's discount — and an inherited
         discount needs no comparison because the product row already
         satisfies the same rule. */
      if (discount !== null && discount > price) {
         return NextResponse.json(
            { message: 'DISCOUNT_EXCEEDS_PRICE' },
            { status: 400 }
         )
      }

      const variant = await prisma.productVariant.update({
         where: { id: variantId },
         data: buildVariantUpdateData(input),
         include: {
            optionValues: {
               include: { optionValue: { include: { option: true } } },
            },
         },
      })

      revalidateTag(CATALOG_TAG, { expire: 0 })
      return NextResponse.json(variant)
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_VARIANT' },
            { status: 400 }
         )
      }
      if (
         typeof error === 'object' &&
         error !== null &&
         'code' in error &&
         error.code === 'P2002'
      ) {
         return NextResponse.json(
            { message: 'SKU_ALREADY_EXISTS' },
            { status: 409 }
         )
      }
      if (
         typeof error === 'object' &&
         error !== null &&
         'code' in error &&
         error.code === 'P2025'
      ) {
         return NextResponse.json(
            { message: 'VARIANT_NOT_FOUND' },
            { status: 404 }
         )
      }
      console.error('[ADMIN_VARIANT_PATCH]', error)
      return NextResponse.json(
         { message: 'VARIANT_UPDATE_FAILED' },
         { status: 500 }
      )
   }
}

export async function DELETE(req: Request, context: RouteContext) {
   if (!adminId(req)) return unauthorized()

   try {
      const { productId, variantId } = await context.params
      if (!productId || !variantId) {
         return NextResponse.json(
            { message: 'VARIANT_ID_REQUIRED' },
            { status: 400 }
         )
      }
      const existing = await prisma.productVariant.findFirst({
         where: { id: variantId, productId },
         select: { id: true },
      })
      if (!existing) {
         return NextResponse.json(
            { message: 'VARIANT_NOT_FOUND' },
            { status: 404 }
         )
      }

      const referenced = await prisma.orderItem.count({
         where: { variantId },
      })
      if (referenced > 0) {
         return NextResponse.json(
            { message: 'VARIANT_REFERENCED_BY_ORDERS' },
            { status: 409 }
         )
      }

      await prisma.productVariant.delete({ where: { id: variantId } })
      revalidateTag(CATALOG_TAG, { expire: 0 })
      return NextResponse.json({ deleted: true })
   } catch (error) {
      console.error('[ADMIN_VARIANT_DELETE]', error)
      return NextResponse.json(
         { message: 'VARIANT_DELETE_FAILED' },
         { status: 500 }
      )
   }
}
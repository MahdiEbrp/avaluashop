import { CATALOG_TAG } from '@/lib/catalog'
import { productVariantsSchema } from '@/lib/catalog-schemas'
import prisma from '@/lib/prisma'
import {
   CONFLICT_SYNC_CODES,
   CatalogSyncError,
   syncProductVariants,
   type OptionInput,
} from '@/lib/product-catalog-sync'
import { adminId } from '@/lib/require-admin'
import { revalidateTag } from 'next/cache'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

interface RouteContext {
   params: Promise<{ productId: string }>
}

/**
 * `/api/admin/products/:id/variants`
 *
 * GET    — current options + variants (what the wizard's variant table shows).
 * POST   — replace the variant matrix. The body carries the full desired
 *          variant list (`{ variants: [...] }`); the existing option axes of
 *          the product are kept as-is (axes are edited through the product
 *          PATCH / options sync). Duplicates, caps and the order-history
 *          guard are enforced by `planVariantSync` inside the transaction.
 *
 * The wizard can also call the product PATCH with `options` + `variants`
 * together; this endpoint exists for the standalone "manage versions" flow
 * where only the matrix changes.
 */

const postSchema = z.object({ variants: productVariantsSchema })

function unauthorized() {
   return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })
}

export async function GET(req: Request, context: RouteContext) {
   if (!adminId(req)) return unauthorized()

   try {
      const { productId } = await context.params
      if (!productId) {
         return NextResponse.json(
            { message: 'PRODUCT_ID_REQUIRED' },
            { status: 400 }
         )
      }
      const product = await prisma.product.findUnique({
         where: { id: productId },
         select: {
            id: true,
            options: {
               orderBy: { sortOrder: 'asc' },
               include: { values: { orderBy: { sortOrder: 'asc' } } },
            },
            variants: {
               orderBy: { sortOrder: 'asc' },
               include: {
                  optionValues: {
                     include: { optionValue: { include: { option: true } } },
                  },
               },
            },
         },
      })
      if (!product) {
         return NextResponse.json(
            { message: 'PRODUCT_NOT_FOUND' },
            { status: 404 }
         )
      }
      return NextResponse.json(product, {
         headers: { 'Cache-Control': 'private, no-store' },
      })
   } catch (error) {
      console.error('[ADMIN_PRODUCT_VARIANTS_GET]', error)
      return NextResponse.json(
         { message: 'VARIANTS_READ_FAILED' },
         { status: 500 }
      )
   }
}

export async function POST(req: Request, context: RouteContext) {
   if (!adminId(req)) return unauthorized()

   try {
      const { productId } = await context.params
      if (!productId) {
         return NextResponse.json(
            { message: 'PRODUCT_ID_REQUIRED' },
            { status: 400 }
         )
      }
      const input = postSchema.parse(await req.json())

      const product = await prisma.product.findUnique({
         where: { id: productId },
         select: { id: true },
      })
      if (!product) {
         return NextResponse.json(
            { message: 'PRODUCT_NOT_FOUND' },
            { status: 404 }
         )
      }

      /* Keep the current axes untouched: re-feed them into the sync so the
         variant diff below sees stable option-value ids. */
      const currentOptions = await prisma.productOption.findMany({
         where: { productId },
         orderBy: { sortOrder: 'asc' },
         include: { values: { orderBy: { sortOrder: 'asc' } } },
      })
      const options: OptionInput[] = currentOptions.map((option) => ({
         id: option.id,
         title: option.title,
         values: option.values.map((value) => ({
            id: value.id,
            value: value.value,
            colorCode: value.colorCode,
         })),
      }))

      if (input.variants.length > 0 && options.length === 0) {
         return NextResponse.json(
            { message: 'NO_OPTIONS_DEFINED' },
            { status: 400 }
         )
      }

      await prisma.$transaction((tx) =>
         syncProductVariants(tx, productId, {
            options,
            variants: input.variants.map((variant) => ({
               id: variant.id ?? null,
               values: variant.values,
               sku: variant.sku ?? null,
               price: variant.price ?? null,
               discount: variant.discount ?? null,
               stock: variant.stock ?? 0,
               image: variant.image ?? null,
               isAvailable: variant.isAvailable ?? true,
            })),
         })
      )

      revalidateTag(CATALOG_TAG, { expire: 0 })
      const fresh = await prisma.product.findUnique({
         where: { id: productId },
         select: {
            id: true,
            variants: {
               orderBy: { sortOrder: 'asc' },
               include: {
                  optionValues: {
                     include: { optionValue: { include: { option: true } } },
                  },
               },
            },
         },
      })
      return NextResponse.json(fresh?.variants ?? [], { status: 201 })
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_VARIANTS' },
            { status: 400 }
         )
      }
      if (error instanceof CatalogSyncError) {
         return NextResponse.json(
            { message: error.code },
            { status: CONFLICT_SYNC_CODES.includes(error.code) ? 409 : 400 }
         )
      }
      console.error('[ADMIN_PRODUCT_VARIANTS_POST]', error)
      return NextResponse.json(
         { message: 'VARIANTS_SYNC_FAILED' },
         { status: 500 }
      )
   }
}
import type { Prisma } from '@/generated/prisma/client'
import { recordAudit } from '@/lib/audit'
import { CATALOG_TAG } from '@/lib/catalog'
import {
   attributeValuesSchema,
   productOptionsSchema,
   productStatusSchema,
   productVariantsSchema,
} from '@/lib/catalog-schemas'
import { mediaUrlSchema } from '@/lib/cloudinary'
import { MAX_TOMAN } from '@/lib/money'
import prisma from '@/lib/prisma'
import {
   CONFLICT_SYNC_CODES,
   CatalogSyncError,
   findMissingRequiredAttributes,
   syncProductAttributeValues,
   syncProductVariants,
} from '@/lib/product-catalog-sync'
import { adminId } from '@/lib/require-admin'
import { revalidateTag } from 'next/cache'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

const productSchema = z
   .object({
      title: z.string().trim().min(1).max(200),
      description: z.string().max(10_000).optional().nullable(),
      images: z.array(mediaUrlSchema).max(20),
      keywords: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
      /* Whole Toman: the column is `Int`, so a fractional price would either
         be rejected by PostgreSQL or silently rounded. */
      price: z.number().int().positive().max(MAX_TOMAN),
      discount: z.number().int().min(0).max(MAX_TOMAN),
      stock: z.number().int().min(0).max(1_000_000),
      categoryId: z.string().min(1).optional(),
      categoryIds: z.array(z.string().min(1)).min(1).max(20).optional(),
      brandId: z.string().min(1),
      isFeatured: z.boolean().default(false),
      isAvailable: z.boolean().default(false),
      isFastDelivery: z.boolean().default(false),
      isPhysical: z.boolean().default(true),
      /* DRAFT vs PUBLISHED is a real state now, not a proxy for
         isAvailable: a draft is "unfinished", isAvailable is "visible". */
      status: productStatusSchema.optional(),
      attributeValues: attributeValuesSchema.optional(),
      options: productOptionsSchema.optional(),
      variants: productVariantsSchema.optional(),
   })
   .refine(
      (value) =>
         Boolean(value.categoryId) || Boolean(value.categoryIds?.length),
      {
         message: 'At least one category is required',
         path: ['categoryIds'],
      }
   )
   .refine((value) => value.discount <= value.price, {
      message: 'Discount cannot exceed price',
      path: ['discount'],
   })

export const productCatalogInclude = {
   categories: true,
   brand: true,
   options: {
      orderBy: { sortOrder: 'asc' as const },
      include: { values: { orderBy: { sortOrder: 'asc' as const } } },
   },
   variants: {
      orderBy: { sortOrder: 'asc' as const },
      include: {
         optionValues: {
            include: { optionValue: { include: { option: true } } },
         },
      },
   },
   attributeValues: {
      include: {
         definition: true,
         option: true,
      },
   },
} satisfies Prisma.ProductInclude

/** Thrown inside the create transaction to roll it back with a 422. */
class RequiredAttributesError extends Error {
   readonly missing: string[]

   constructor(missing: string[]) {
      super('REQUIRED_ATTRIBUTES_MISSING')
      this.name = 'RequiredAttributesError'
      this.missing = missing
   }
}

function unauthorized() {
   return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })
}

function invalidProduct() {
   return NextResponse.json({ message: 'INVALID_PRODUCT' }, { status: 400 })
}

export function catalogSyncErrorResponse(error: CatalogSyncError) {
   return NextResponse.json(
      { message: error.code },
      { status: CONFLICT_SYNC_CODES.includes(error.code) ? 409 : 400 }
   )
}

/**
 * A unique-constraint violation, recognisable without importing Prisma's error
 * class (which the edge runtime does not always carry).
 *
 * `P2002` on a variant write is almost always the SKU, which is the one unique
 * column the admin types by hand. The database is the only authority on whether
 * a SKU is free — a pre-flight `SELECT` cannot see a concurrent request — so
 * the conflict is detected here, at the write that lost the race, and answered
 * as a 409 rather than a 500.
 */
export function isUniqueConstraintViolation(error: unknown): boolean {
   return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: unknown }).code === 'P2002'
   )
}

/** 409 for a SKU that is already taken, wherever the collision surfaces. */
export function skuConflictResponse() {
   return NextResponse.json({ message: 'SKU_ALREADY_EXISTS' }, { status: 409 })
}

export async function GET(req: Request) {
   if (!adminId(req)) return unauthorized()

   try {
      const { searchParams } = new URL(req.url)
      const categoryId = searchParams.get('categoryId')
      const featuredParam = searchParams.get('isFeatured')
      const statusParam = searchParams.get('status')
      const status =
         statusParam === null || statusParam === ''
            ? undefined
            : productStatusSchema.parse(statusParam)
      const products = await prisma.product.findMany({
         where: {
            ...(categoryId ? { categories: { some: { id: categoryId } } } : {}),
            ...(featuredParam === null
               ? {}
               : { isFeatured: featuredParam === 'true' }),
            ...(status ? { status } : {}),
         },
         include: { categories: true, brand: true },
         orderBy: { createdAt: 'desc' },
      })

      return NextResponse.json(products, {
         headers: { 'Cache-Control': 'private, no-store' },
      })
   } catch (error) {
      console.error('[ADMIN_PRODUCTS_GET]', error)
      return NextResponse.json(
         { message: 'PRODUCTS_READ_FAILED' },
         { status: 500 }
      )
   }
}

export async function POST(req: Request) {
   const admin = adminId(req)
   if (!admin) return unauthorized()

   try {
      const input = productSchema.parse(await req.json())
      /* The schema refine guarantees at least one of the two shapes below. */
      const categoryIds = [
         ...new Set([
            ...(input.categoryIds ?? []),
            ...(input.categoryId ? [input.categoryId] : []),
         ]),
      ]
      const [brand, categories] = await Promise.all([
         prisma.brand.findUnique({
            where: { id: input.brandId },
            select: { id: true },
         }),
         prisma.category.findMany({
            where: { id: { in: categoryIds } },
            select: { id: true },
         }),
      ])

      if (!brand || categories.length !== categoryIds.length) {
         return NextResponse.json(
            { message: 'BRAND_OR_CATEGORY_NOT_FOUND' },
            { status: 400 }
         )
      }

      const status = input.status ?? 'PUBLISHED'
      const hasVariants = Boolean(input.variants?.length)

      const product = await prisma.$transaction(async (tx) => {
         const created = await tx.product.create({
            data: {
               title: input.title,
               description: input.description ?? null,
               images: input.images,
               keywords: input.keywords ?? [],
               price: input.price,
               discount: input.discount,
               /* With variants, per-variant stock is the source of truth; the
                  product column keeps the submitted value for backwards
                  compatibility but sales read `resolveEffectiveSale`. */
               stock: input.stock,
               status,
               isFeatured: input.isFeatured,
               isAvailable: input.isAvailable,
               isFastDelivery: input.isFastDelivery,
               isPhysical: input.isPhysical,
               brand: { connect: { id: input.brandId } },
               categories: { connect: categoryIds.map((id) => ({ id })) },
            },
            include: productCatalogInclude,
         })

         if (input.attributeValues?.length) {
            await syncProductAttributeValues(
               tx,
               created.id,
               input.attributeValues
            )
         }
         if (hasVariants || input.options?.length) {
            await syncProductVariants(tx, created.id, {
               options: input.options ?? [],
               variants: input.variants ?? [],
            })
         }
         if (status === 'PUBLISHED') {
            const missing = await findMissingRequiredAttributes(
               tx,
               created.id,
               categoryIds
            )
            if (missing.length > 0) throw new RequiredAttributesError(missing)
         }

         /* A create has no diff to compare against, so the snapshot itself is
            the record: enough to answer "what did this admin add" without a
            join to a row that may since have changed. */
         await recordAudit(tx, {
            actorId: admin,
            actorRole: 'admin',
            action: 'PRODUCT_CREATE',
            entityType: 'Product',
            entityId: created.id,
            metadata: {
               title: created.title,
               status,
               hasVariants,
               categoryIds,
            },
         })

         return created
      })

      revalidateTag(CATALOG_TAG, { expire: 0 })
      return NextResponse.json(product, { status: 201 })
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError)
         return invalidProduct()
      if (error instanceof RequiredAttributesError) {
         return NextResponse.json(
            { message: error.message, missing: error.missing },
            { status: 422 }
         )
      }
      if (error instanceof CatalogSyncError)
         return catalogSyncErrorResponse(error)
      if (isUniqueConstraintViolation(error)) return skuConflictResponse()
      console.error('[ADMIN_PRODUCTS_POST]', error)
      return NextResponse.json(
         { message: 'PRODUCT_CREATE_FAILED' },
         { status: 500 }
      )
   }
}

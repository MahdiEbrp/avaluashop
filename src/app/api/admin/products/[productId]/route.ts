import { CATALOG_TAG } from '@/lib/catalog'
import {
   attributeValuesSchema,
   productOptionsSchema,
   productStatusSchema,
   productVariantsSchema,
} from '@/lib/catalog-schemas'
import { mediaUrlSchema } from '@/lib/cloudinary'
import { MAX_TOMAN, findPriceRuleViolation } from '@/lib/money'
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
import { productCatalogInclude } from '@/app/api/admin/products/route'

interface RouteContext {
   params: Promise<{ productId: string }>
}

const productPatchSchema = z
   .object({
      title: z.string().trim().min(1).max(200).optional(),
      description: z.string().max(10_000).nullable().optional(),
      images: z.array(mediaUrlSchema).max(20).optional(),
      keywords: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
      price: z.number().int().positive().max(MAX_TOMAN).optional(),
      discount: z.number().int().min(0).max(MAX_TOMAN).optional(),
      stock: z.number().int().min(0).max(1_000_000).optional(),
      categoryId: z.string().min(1).optional(),
      categoryIds: z.array(z.string().min(1)).min(1).max(20).optional(),
      brandId: z.string().min(1).optional(),
      isFeatured: z.boolean().optional(),
      isAvailable: z.boolean().optional(),
      isFastDelivery: z.boolean().optional(),
      isPhysical: z.boolean().optional(),
      status: productStatusSchema.optional(),
      /* The wizard always submits the COMPLETE catalog state, so these are
         replace-semantics: omit a field to leave it untouched, submit it to
         sync the whole set (empty array clears). */
      attributeValues: attributeValuesSchema.optional(),
      options: productOptionsSchema.optional(),
      variants: productVariantsSchema.optional(),
   })
   .refine((value) => Object.keys(value).length > 0, {
      message: 'At least one field is required',
   })

type ProductPatchInput = z.infer<typeof productPatchSchema>

/** Thrown inside the patch transaction to roll it back with a 422. */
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

async function verifyRelationsExist(input: ProductPatchInput) {
   if (input.brandId) {
      const brand = await prisma.brand.findUnique({
         where: { id: input.brandId },
         select: { id: true },
      })
      if (!brand) {
         return NextResponse.json(
            { message: 'BRAND_NOT_FOUND' },
            { status: 400 }
         )
      }
   }
   const categoryIds = input.categoryIds ??
      (input.categoryId ? [input.categoryId] : [])
   if (categoryIds.length > 0) {
      const categories = await prisma.category.findMany({
         where: { id: { in: categoryIds } },
         select: { id: true },
      })
      if (categories.length !== categoryIds.length) {
         return NextResponse.json(
            { message: 'CATEGORY_NOT_FOUND' },
            { status: 400 }
         )
      }
   }
   return null
}

function buildProductUpdateData(
   input: ProductPatchInput,
   stock: number,
   variantCount: number
) {
   const {
      categoryId,
      categoryIds,
      brandId,
      status,
      attributeValues,
      options,
      variants,
      ...fields
   } = input
   const resolvedCategoryIds = categoryIds ??
      (categoryId ? [categoryId] : [])
   return {
      ...fields,
      ...(status === undefined ? {} : { status }),
      ...(brandId ? { brand: { connect: { id: brandId } } } : {}),
      ...(resolvedCategoryIds.length > 0
         ? { categories: { set: resolvedCategoryIds.map((id) => ({ id })) } }
         : {}),
      /* Legacy guard for variant-less products: stock 0 means unbuyable.
         With variants, per-variant stock is the single source of truth and
         the product column must not shadow it. */
      ...(input.stock !== undefined && stock === 0 && variantCount === 0
         ? { isAvailable: false }
         : {}),
   }
}

export async function GET(req: Request, context: RouteContext) {
   if (!adminId(req)) return unauthorized()

   try {
      const { productId } = await context.params
      if (!productId)
         return NextResponse.json(
            { message: 'PRODUCT_ID_REQUIRED' },
            { status: 400 }
         )
      const product = await prisma.product.findUnique({
         where: { id: productId },
         include: productCatalogInclude,
      })
      if (!product)
         return NextResponse.json(
            { message: 'PRODUCT_NOT_FOUND' },
            { status: 404 }
         )

      return NextResponse.json(product, {
         headers: { 'Cache-Control': 'private, no-store' },
      })
   } catch (error) {
      console.error('[ADMIN_PRODUCT_GET]', error)
      return NextResponse.json(
         { message: 'PRODUCT_READ_FAILED' },
         { status: 500 }
      )
   }
}

export async function PATCH(req: Request, context: RouteContext) {
   if (!adminId(req)) return unauthorized()

   try {
      const { productId } = await context.params
      if (!productId)
         return NextResponse.json(
            { message: 'PRODUCT_ID_REQUIRED' },
            { status: 400 }
         )
      const input = productPatchSchema.parse(await req.json())
      const existing = await prisma.product.findUnique({
         where: { id: productId },
         select: { id: true, price: true, discount: true, stock: true, status: true },
      })
      if (!existing)
         return NextResponse.json(
            { message: 'PRODUCT_NOT_FOUND' },
            { status: 404 }
         )

      const price = input.price ?? existing.price
      const discount = input.discount ?? existing.discount
      const stock = input.stock ?? existing.stock
      /* Shared with the create route so the two can never disagree again;
         this is the rule the DB CHECK enforces as the last line. */
      const priceViolation = findPriceRuleViolation(price, discount)
      if (priceViolation) {
         return NextResponse.json({ message: priceViolation }, { status: 400 })
      }

      const relationError = await verifyRelationsExist(input)
      if (relationError) return relationError

      await prisma.$transaction(async (tx) => {
         if (input.attributeValues !== undefined) {
            await syncProductAttributeValues(
               tx,
               productId,
               input.attributeValues
            )
         }
         if (input.options !== undefined || input.variants !== undefined) {
            await syncProductVariants(tx, productId, {
               options: input.options ?? [],
               variants: input.variants ?? [],
            })
         }
         const variantCount = await tx.productVariant.count({
            where: { productId },
         })

         const updated = await tx.product.update({
            where: { id: productId },
            data: buildProductUpdateData(input, stock, variantCount),
         })

         const status = input.status ?? existing.status
         if (status === 'PUBLISHED') {
            const categoryRows = await tx.product.findUnique({
               where: { id: productId },
               select: { categories: { select: { id: true } } },
            })
            const categoryIds = input.categoryIds ??
               (input.categoryId
                  ? [input.categoryId]
                  : categoryRows?.categories.map((row) => row.id) ?? [])
            const missing = await findMissingRequiredAttributes(
               tx,
               productId,
               categoryIds
            )
            if (missing.length > 0) throw new RequiredAttributesError(missing)
         }
         return updated
      })

      revalidateTag(CATALOG_TAG, { expire: 0 })
      const fresh = await prisma.product.findUnique({
         where: { id: productId },
         include: productCatalogInclude,
      })
      return NextResponse.json(fresh)
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_PRODUCT' },
            { status: 400 }
         )
      }
      if (error instanceof RequiredAttributesError) {
         return NextResponse.json(
            { message: error.message, missing: error.missing },
            { status: 422 }
         )
      }
      if (error instanceof CatalogSyncError) {
         return NextResponse.json(
            { message: error.code },
            { status: CONFLICT_SYNC_CODES.includes(error.code) ? 409 : 400 }
         )
      }
      console.error('[ADMIN_PRODUCT_PATCH]', error)
      return NextResponse.json(
         { message: 'PRODUCT_UPDATE_FAILED' },
         { status: 500 }
      )
   }
}

export async function DELETE(req: Request, context: RouteContext) {
   if (!adminId(req)) return unauthorized()

   try {
      const { productId } = await context.params
      if (!productId)
         return NextResponse.json(
            { message: 'PRODUCT_ID_REQUIRED' },
            { status: 400 }
         )
      const existing = await prisma.product.findUnique({
         where: { id: productId },
         select: { id: true },
      })
      if (!existing)
         return NextResponse.json(
            { message: 'PRODUCT_NOT_FOUND' },
            { status: 404 }
         )

      const [orders, cartItems, reviews, wishlists] = await Promise.all([
         prisma.orderItem.count({ where: { productId } }),
         prisma.cartItem.count({ where: { productId } }),
         prisma.productReview.count({ where: { productId } }),
         prisma.user.count({
            where: { wishlist: { some: { id: productId } } },
         }),
      ])

      if (orders + cartItems + reviews + wishlists > 0) {
         const product = await prisma.product.update({
            where: { id: productId },
            data: {
               isAvailable: false,
               stock: 0,
               status: 'ARCHIVED',
            },
            select: { id: true, isAvailable: true, stock: true, status: true },
         })
         revalidateTag(CATALOG_TAG, { expire: 0 })
         return NextResponse.json({ ...product, archived: true })
      }

      await prisma.product.delete({ where: { id: productId } })
      revalidateTag(CATALOG_TAG, { expire: 0 })
      return NextResponse.json({ deleted: true })
   } catch (error) {
      console.error('[ADMIN_PRODUCT_DELETE]', error)
      return NextResponse.json(
         { message: 'PRODUCT_DELETE_FAILED' },
         { status: 500 }
      )
   }
}
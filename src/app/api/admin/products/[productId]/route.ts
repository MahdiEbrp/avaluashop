import { CATALOG_TAG } from '@/lib/catalog'
import { mediaUrlSchema } from '@/lib/cloudinary'
import { MAX_TOMAN } from '@/lib/money'
import prisma from '@/lib/prisma'
import { adminId } from '@/lib/require-admin'
import { revalidateTag } from 'next/cache'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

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
   })
   .refine((value) => Object.keys(value).length > 0, {
      message: 'At least one field is required',
   })

type ProductPatchInput = z.infer<typeof productPatchSchema>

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

function buildProductUpdateData(input: ProductPatchInput, stock: number) {
   const { categoryId, categoryIds, brandId, ...fields } = input
   const resolvedCategoryIds = categoryIds ??
      (categoryId ? [categoryId] : [])
   return {
      ...fields,
      ...(brandId ? { brand: { connect: { id: brandId } } } : {}),
      ...(resolvedCategoryIds.length > 0
         ? { categories: { set: resolvedCategoryIds.map((id) => ({ id })) } }
         : {}),
      ...(input.stock !== undefined && stock === 0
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
         include: { categories: true, brand: true },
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
         select: { id: true, price: true, discount: true, stock: true },
      })
      if (!existing)
         return NextResponse.json(
            { message: 'PRODUCT_NOT_FOUND' },
            { status: 404 }
         )

      const price = input.price ?? existing.price
      const discount = input.discount ?? existing.discount
      const stock = input.stock ?? existing.stock
      if (discount > price) {
         return NextResponse.json(
            { message: 'DISCOUNT_EXCEEDS_PRICE' },
            { status: 400 }
         )
      }

      const relationError = await verifyRelationsExist(input)
      if (relationError) return relationError

      const product = await prisma.product.update({
         where: { id: productId },
         data: buildProductUpdateData(input, stock),
         include: { categories: true, brand: true },
      })

      revalidateTag(CATALOG_TAG, { expire: 0 })
      return NextResponse.json(product)
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_PRODUCT' },
            { status: 400 }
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
            data: { isAvailable: false, stock: 0 },
            select: { id: true, isAvailable: true, stock: true },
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

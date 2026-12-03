import { CATALOG_TAG } from '@/lib/catalog'
import { mediaUrlSchema } from '@/lib/cloudinary'
import { MAX_TOMAN } from '@/lib/money'
import prisma from '@/lib/prisma'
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
   })
   .refine((value) => Boolean(value.categoryId) || Boolean(value.categoryIds?.length), {
      message: 'At least one category is required',
      path: ['categoryIds'],
   })
   .refine((value) => value.discount <= value.price, {
      message: 'Discount cannot exceed price',
      path: ['discount'],
   })

function unauthorized() {
   return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })
}

function invalidProduct() {
   return NextResponse.json({ message: 'INVALID_PRODUCT' }, { status: 400 })
}

export async function GET(req: Request) {
   if (!adminId(req)) return unauthorized()

   try {
      const { searchParams } = new URL(req.url)
      const categoryId = searchParams.get('categoryId')
      const featuredParam = searchParams.get('isFeatured')
      const products = await prisma.product.findMany({
         where: {
            ...(categoryId ? { categories: { some: { id: categoryId } } } : {}),
            ...(featuredParam === null
               ? {}
               : { isFeatured: featuredParam === 'true' }),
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
   if (!adminId(req)) return unauthorized()

   try {
      const input = productSchema.parse(await req.json())
      /* The schema refine guarantees at least one of the two shapes below. */
      const categoryIds = [
         ...(input.categoryIds ?? []),
         ...(input.categoryId ? [input.categoryId] : []),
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

      const product = await prisma.product.create({
         data: {
            title: input.title,
            description: input.description ?? null,
            images: input.images,
            keywords: input.keywords ?? [],
            price: input.price,
            discount: input.discount,
            stock: input.stock,
            isFeatured: input.isFeatured,
            isAvailable: input.isAvailable && input.stock > 0,
            isFastDelivery: input.isFastDelivery,
            isPhysical: input.isPhysical,
            brand: { connect: { id: input.brandId } },
            categories: { connect: categoryIds.map((id) => ({ id })) },
         },
         include: { categories: true, brand: true },
      })

      revalidateTag(CATALOG_TAG, { expire: 0 })
      return NextResponse.json(product, { status: 201 })
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError)
         return invalidProduct()
      console.error('[ADMIN_PRODUCTS_POST]', error)
      return NextResponse.json(
         { message: 'PRODUCT_CREATE_FAILED' },
         { status: 500 }
      )
   }
}

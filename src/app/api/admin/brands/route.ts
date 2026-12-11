import { CATALOG_TAG } from '@/lib/catalog'
import { requirePermission, forbidden } from '@/lib/require-permission'
import { mediaUrlSchema } from '@/lib/cloudinary'
import prisma from '@/lib/prisma'
import { revalidateTag } from 'next/cache'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

const brandSchema = z.object({
   title: z.string().trim().min(2).max(100),
   description: z.string().trim().max(500).optional().nullable(),
   logo: mediaUrlSchema.optional().nullable(),
})

export async function GET(req: Request) {
   if (!(await requirePermission(req, 'brands', 'read'))) return forbidden()

   try {
      const brands = await prisma.brand.findMany({
         include: { _count: { select: { products: true } } },
         orderBy: { title: 'asc' },
      })
      return NextResponse.json(brands, {
         headers: { 'Cache-Control': 'private, no-store' },
      })
   } catch (error) {
      console.error('[ADMIN_BRANDS_GET]', error)
      return NextResponse.json(
         { message: 'BRANDS_READ_FAILED' },
         { status: 500 }
      )
   }
}

export async function POST(req: Request) {
   if (!(await requirePermission(req, 'brands', 'write'))) return forbidden()

   try {
      const input = brandSchema.parse(await req.json())
      const brand = await prisma.brand.create({ data: input })
      revalidateTag(CATALOG_TAG, { expire: 0 })
      return NextResponse.json(brand, { status: 201 })
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json({ message: 'INVALID_BRAND' }, { status: 400 })
      }
      if (
         typeof error === 'object' &&
         error !== null &&
         'code' in error &&
         error.code === 'P2002'
      ) {
         return NextResponse.json(
            { message: 'BRAND_ALREADY_EXISTS' },
            { status: 409 }
         )
      }
      console.error('[ADMIN_BRANDS_POST]', error)
      return NextResponse.json(
         { message: 'BRAND_CREATE_FAILED' },
         { status: 500 }
      )
   }
}

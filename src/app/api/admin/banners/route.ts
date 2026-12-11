import { mediaUrlSchema } from '@/lib/cloudinary'
import { requirePermission, forbidden } from '@/lib/require-permission'
import prisma from '@/lib/prisma'
import { getErrorResponse } from '@/lib/utils'
import { revalidatePath } from 'next/cache'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

/**
 * Banners are the storefront hero strip. They are not part of the catalogue
 * cache, so a write invalidates the home page itself.
 */
const bannerBody = z.object({
   label: z.string().min(1).max(120),
   image: mediaUrlSchema,
   mobileImage: mediaUrlSchema.optional().nullable(),
   linkUrl: z.string().trim().max(300).optional().nullable(),
   isActive: z.boolean().optional(),
   sortOrder: z.number().int().min(0).max(100_000).optional(),
   categoryIds: z.array(z.string().min(1)).max(50).optional(),
})

export async function GET(req: Request) {
   if (!(await requirePermission(req, 'banners', 'read'))) return forbidden()

   try {
      const banners = await prisma.banner.findMany({
         include: { categories: true },
         orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      })

      return NextResponse.json(banners)
   } catch (error) {
      console.error('[BANNERS_GET]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

export async function POST(req: Request) {
   if (!(await requirePermission(req, 'banners', 'write'))) return forbidden()

   try {
      const { categoryIds, ...data } = bannerBody.parse(await req.json())
      if (categoryIds && categoryIds.length > 0) {
         const found = await prisma.category.findMany({
            where: { id: { in: categoryIds } },
            select: { id: true },
         })
         if (found.length !== new Set(categoryIds).size) {
            return getErrorResponse(400, 'CATEGORY_NOT_FOUND')
         }
      }
      const banner = await prisma.banner.create({
         data: {
            ...data,
            ...(categoryIds
               ? { categories: { connect: categoryIds.map((id) => ({ id })) } }
               : {}),
         },
         include: { categories: true },
      })

      revalidatePath('/')

      return NextResponse.json(banner)
   } catch (error) {
      if (error instanceof ZodError) {
         return getErrorResponse(400, 'INVALID BANNER', error)
      }

      console.error('[BANNERS_POST]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

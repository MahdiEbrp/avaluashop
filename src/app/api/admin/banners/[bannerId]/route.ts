import { mediaUrlSchema } from '@/lib/cloudinary'
import { requirePermission, forbidden } from '@/lib/require-permission'
import prisma from '@/lib/prisma'
import { getErrorResponse } from '@/lib/utils'
import { revalidatePath } from 'next/cache'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

const bannerPatch = z
   .object({
      label: z.string().min(1).max(120),
      image: mediaUrlSchema,
      mobileImage: mediaUrlSchema.nullable(),
      linkUrl: z.string().trim().max(300).nullable(),
      isActive: z.boolean(),
      sortOrder: z.number().int().min(0).max(100_000),
      categoryIds: z.array(z.string().min(1)).max(50),
   })
   .partial()
   .refine((value) => Object.keys(value).length > 0, {
      message: 'At least one field is required',
   })

type RouteContext = Readonly<{ params: Promise<{ bannerId: string }> }>

export async function GET(req: Request, { params }: RouteContext) {
   if (!(await requirePermission(req, 'banners', 'read'))) return forbidden()

   const { bannerId } = await params

   try {
      const banner = await prisma.banner.findUnique({
         where: { id: bannerId },
         include: { categories: true },
      })

      if (!banner) return getErrorResponse(404, 'BANNER NOT FOUND')

      return NextResponse.json(banner)
   } catch (error) {
      console.error('[BANNER_GET]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

export async function PATCH(req: Request, { params }: RouteContext) {
   if (!(await requirePermission(req, 'banners', 'write'))) return forbidden()

   const { bannerId } = await params

   try {
      const { categoryIds, ...data } = bannerPatch.parse(await req.json())

      const existing = await prisma.banner.findUnique({
         where: { id: bannerId },
         select: { id: true },
      })

      if (!existing) return getErrorResponse(404, 'BANNER NOT FOUND')

      if (categoryIds && categoryIds.length > 0) {
         const found = await prisma.category.findMany({
            where: { id: { in: categoryIds } },
            select: { id: true },
         })
         if (found.length !== new Set(categoryIds).size) {
            return getErrorResponse(400, 'CATEGORY_NOT_FOUND')
         }
      }

      const banner = await prisma.banner.update({
         where: { id: bannerId },
         data: {
            ...data,
            ...(categoryIds
               ? { categories: { set: categoryIds.map((id) => ({ id })) } }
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

      console.error('[BANNER_PATCH]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

export async function DELETE(req: Request, { params }: RouteContext) {
   if (!(await requirePermission(req, 'banners', 'write'))) return forbidden()

   const { bannerId } = await params

   try {
      const existing = await prisma.banner.findUnique({
         where: { id: bannerId },
         select: { id: true },
      })

      if (!existing) return getErrorResponse(404, 'BANNER NOT FOUND')

      /* A banner can be attached to categories, so detach before deleting —
         otherwise the foreign key answers with a 500. */
      await prisma.banner.update({
         where: { id: bannerId },
         data: { categories: { set: [] } },
      })

      const banner = await prisma.banner.delete({ where: { id: bannerId } })

      revalidatePath('/')

      return NextResponse.json(banner)
   } catch (error) {
      console.error('[BANNER_DELETE]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

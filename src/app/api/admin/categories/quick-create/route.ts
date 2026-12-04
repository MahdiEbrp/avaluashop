import { CATALOG_TAG } from '@/lib/catalog'
import { mediaUrlSchema } from '@/lib/cloudinary'
import prisma from '@/lib/prisma'
import { adminId } from '@/lib/require-admin'
import { revalidateTag } from 'next/cache'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

/**
 * `POST /api/admin/categories/quick-create`
 *
 * The wizard's "category not in the tree? create it" action — including
 * subcategories (`parentId`). Find-or-create by title (exact match, trimmed,
 * case-insensitive, global): if the category already exists it is returned
 * with `created: false`, so the form auto-selects it without a second tab.
 */

const quickCreateSchema = z.object({
   title: z.string().trim().min(2).max(100),
   description: z.string().trim().max(500).optional().nullable(),
   image: mediaUrlSchema.optional().nullable(),
   parentId: z.string().trim().min(1).optional().nullable(),
})

function unauthorized() {
   return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })
}

export async function POST(req: Request) {
   if (!adminId(req)) return unauthorized()

   try {
      const input = quickCreateSchema.parse(await req.json())

      const existing = await prisma.category.findFirst({
         where: { title: { equals: input.title, mode: 'insensitive' } },
      })
      if (existing) {
         return NextResponse.json({ ...existing, created: false })
      }

      if (input.parentId) {
         const parent = await prisma.category.findUnique({
            where: { id: input.parentId },
            select: { id: true },
         })
         if (!parent) {
            return NextResponse.json(
               { message: 'PARENT_NOT_FOUND' },
               { status: 400 }
            )
         }
      }

      const count = await prisma.category.count({
         where: { parentId: input.parentId ?? null },
      })
      const category = await prisma.category.create({
         data: {
            title: input.title,
            description: input.description ?? null,
            image: input.image ?? null,
            parentId: input.parentId ?? null,
            isActive: true,
            sortOrder: count,
         },
      })
      revalidateTag(CATALOG_TAG, { expire: 0 })
      return NextResponse.json({ ...category, created: true }, { status: 201 })
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json({ message: 'INVALID_CATEGORY' }, { status: 400 })
      }
      console.error('[ADMIN_CATEGORIES_QUICK_CREATE]', error)
      return NextResponse.json(
         { message: 'CATEGORY_CREATE_FAILED' },
         { status: 500 }
      )
   }
}
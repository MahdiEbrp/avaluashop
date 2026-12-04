import { CATALOG_TAG } from '@/lib/catalog'
import { categoryAttributeLinkSchema } from '@/lib/catalog-schemas'
import prisma from '@/lib/prisma'
import { adminId } from '@/lib/require-admin'
import { revalidateTag } from 'next/cache'
import { NextResponse } from 'next/server'
import { ZodError } from 'zod'

interface RouteContext {
   params: Promise<{ categoryId: string }>
}

/**
 * `/api/admin/categories/:id/attributes`
 *
 * GET    — the attributes linked to this category (with their options), which
 *          is exactly what the product wizard offers for products in it.
 * POST   — link an existing attribute ({ attributeId, isRequired?, sortOrder? }).
 * DELETE — unlink via `?attributeId=…`. Unlinking never deletes product
 *          values; it only removes the attribute from this category's form.
 */

function unauthorized() {
   return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })
}

export async function GET(req: Request, context: RouteContext) {
   if (!adminId(req)) return unauthorized()

   try {
      const { categoryId } = await context.params
      if (!categoryId) {
         return NextResponse.json(
            { message: 'CATEGORY_ID_REQUIRED' },
            { status: 400 }
         )
      }
      const links = await prisma.categoryAttribute.findMany({
         where: { categoryId },
         include: {
            attribute: {
               include: {
                  options: {
                     orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
                  },
               },
            },
         },
         orderBy: [{ sortOrder: 'asc' }],
      })

      return NextResponse.json(
         links.map((link) => ({ ...link.attribute, linkRequired: link.isRequired })),
         { headers: { 'Cache-Control': 'private, no-store' } }
      )
   } catch (error) {
      console.error('[ADMIN_CATEGORY_ATTRIBUTES_GET]', error)
      return NextResponse.json(
         { message: 'CATEGORY_ATTRIBUTES_READ_FAILED' },
         { status: 500 }
      )
   }
}

export async function POST(req: Request, context: RouteContext) {
   if (!adminId(req)) return unauthorized()

   try {
      const { categoryId } = await context.params
      if (!categoryId) {
         return NextResponse.json(
            { message: 'CATEGORY_ID_REQUIRED' },
            { status: 400 }
         )
      }
      const input = categoryAttributeLinkSchema.parse(await req.json())

      const [category, attribute] = await Promise.all([
         prisma.category.findUnique({
            where: { id: categoryId },
            select: { id: true },
         }),
         prisma.attributeDefinition.findUnique({
            where: { id: input.attributeId },
            select: { id: true },
         }),
      ])
      if (!category || !attribute) {
         return NextResponse.json(
            { message: 'NOT_FOUND' },
            { status: 404 }
         )
      }

      const existing = await prisma.categoryAttribute.findUnique({
         where: {
            categoryId_attributeId: {
               categoryId,
               attributeId: input.attributeId,
            },
         },
         select: { categoryId: true },
      })
      if (existing) {
         return NextResponse.json(
            { message: 'ALREADY_LINKED' },
            { status: 409 }
         )
      }

      const link = await prisma.categoryAttribute.create({
         data: {
            categoryId,
            attributeId: input.attributeId,
            isRequired: input.isRequired ?? false,
            sortOrder: input.sortOrder ?? 0,
         },
      })
      revalidateTag(CATALOG_TAG, { expire: 0 })
      return NextResponse.json(link, { status: 201 })
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_LINK' },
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
            { message: 'ALREADY_LINKED' },
            { status: 409 }
         )
      }
      console.error('[ADMIN_CATEGORY_ATTRIBUTES_POST]', error)
      return NextResponse.json(
         { message: 'LINK_CREATE_FAILED' },
         { status: 500 }
      )
   }
}

export async function DELETE(req: Request, context: RouteContext) {
   if (!adminId(req)) return unauthorized()

   try {
      const { categoryId } = await context.params
      const { searchParams } = new URL(req.url)
      const attributeId = searchParams.get('attributeId')
      if (!categoryId || !attributeId) {
         return NextResponse.json(
            { message: 'CATEGORY_ID_REQUIRED' },
            { status: 400 }
         )
      }

      await prisma.categoryAttribute.deleteMany({
         where: { categoryId, attributeId },
      })
      revalidateTag(CATALOG_TAG, { expire: 0 })
      return NextResponse.json({ unlinked: true })
   } catch (error) {
      console.error('[ADMIN_CATEGORY_ATTRIBUTES_DELETE]', error)
      return NextResponse.json(
         { message: 'UNLINK_FAILED' },
         { status: 500 }
      )
   }
}
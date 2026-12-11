import { CATALOG_TAG } from '@/lib/catalog'
import { requirePermission, forbidden } from '@/lib/require-permission'
import { categoryAttributeLinkSchema } from '@/lib/catalog-schemas'
import prisma from '@/lib/prisma'
import { revalidateTag } from 'next/cache'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

interface RouteContext {
   params: Promise<{ categoryId: string }>
}

/**
 * `/api/admin/categories/:id/attributes`
 *
 * GET    — the attributes linked to this category (with their options), which
 *          is exactly what the product wizard offers for products in it.
 * POST   — link an existing attribute ({ attributeId, isRequired?, sortOrder? }).
 * PUT    — replace the whole list, in order (the «ویژگی‌های این دسته» editor).
 * DELETE — unlink via `?attributeId=…`. Unlinking never deletes product
 *          values; it only removes the attribute from this category's form.
 */

export async function GET(req: Request, context: RouteContext) {
   if (!(await requirePermission(req, 'categories', 'read'))) return forbidden()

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
   if (!(await requirePermission(req, 'categories', 'write'))) return forbidden()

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
   if (!(await requirePermission(req, 'categories', 'write'))) return forbidden()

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
const replaceSchema = z.object({
   attributes: z
      .array(
         z.object({
            attributeId: z.string().min(1),
            isRequired: z.boolean().optional(),
            sortOrder: z.number().int().min(0).max(1000).optional(),
         })
      )
      .max(200),
})

/**
 * Replace this category's attribute list in one write.
 *
 * The editor reorders and toggles «الزامی» on rows that are already saved, so
 * a per-row POST/DELETE pair would leave the list half-updated when one call
 * fails. One list in, one transaction out: the order is the array's order.
 *
 * Unlinking is not deleting: `ProductAttributeValue` rows for products in this
 * category keep pointing at the definition, which now simply stops appearing
 * in this category's form. T7 cleans those up explicitly, with a notice.
 */
export async function PUT(req: Request, context: RouteContext) {
   if (!(await requirePermission(req, 'categories', 'write'))) return forbidden()

   try {
      const { categoryId } = await context.params
      if (!categoryId) {
         return NextResponse.json(
            { message: 'CATEGORY_ID_REQUIRED' },
            { status: 400 }
         )
      }
      const input = replaceSchema.parse(await req.json())

      const category = await prisma.category.findUnique({
         where: { id: categoryId },
         select: { id: true },
      })
      if (!category) {
         return NextResponse.json(
            { message: 'CATEGORY_NOT_FOUND' },
            { status: 404 }
         )
      }

      const ids = input.attributes.map((link) => link.attributeId)
      if (new Set(ids).size !== ids.length) {
         return NextResponse.json(
            { message: 'INVALID_ATTRIBUTE' },
            { status: 422 }
         )
      }

      const existing = await prisma.attributeDefinition.findMany({
         where: { id: { in: ids } },
         select: { id: true },
      })
      if (existing.length !== ids.length) {
         return NextResponse.json(
            { message: 'ATTRIBUTE_NOT_FOUND' },
            { status: 422 }
         )
      }

      await prisma.$transaction(async (tx) => {
         await tx.categoryAttribute.deleteMany({ where: { categoryId } })

         for (const [index, link] of input.attributes.entries()) {
            await tx.categoryAttribute.create({
               data: {
                  categoryId,
                  attributeId: link.attributeId,
                  isRequired: link.isRequired ?? false,
                  sortOrder: link.sortOrder ?? index,
               },
            })
         }
      })

      revalidateTag(CATALOG_TAG, { expire: 0 })

      const saved = await prisma.categoryAttribute.findMany({
         where: { categoryId },
         select: { attributeId: true, isRequired: true, sortOrder: true },
         orderBy: [{ sortOrder: 'asc' }],
      })

      return NextResponse.json(saved)
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_ATTRIBUTE' },
            { status: 422 }
         )
      }
      console.error('[ADMIN_CATEGORY_ATTRIBUTES_PUT]', error)
      return NextResponse.json(
         { message: 'ATTRIBUTE_UPDATE_FAILED' },
         { status: 500 }
      )
   }
}

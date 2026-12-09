import { CATALOG_TAG } from '@/lib/catalog'
import { attributeDefinitionCreateSchema } from '@/lib/catalog-schemas'
import { normalizeAttributeKey } from '@/lib/attributes'
import { verifyGroupExists } from '@/lib/attribute-groups'
import prisma from '@/lib/prisma'
import { adminId } from '@/lib/require-admin'
import { revalidateTag } from 'next/cache'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

/**
 * `/api/admin/attributes`
 *
 * GET  — every attribute definition with its options and category links.
 *        Optional `?categoryIds=a,b` narrows the list to the attributes
 *        linked to those categories (what the product wizard shows for the
 *        selected categories); `?filterable=true` narrows to storefront
 *        filter facets.
 * POST — create a definition (optionally with its first options and category
 *        links). The machine `key` is derived from the name when omitted and
 *        always de-duplicated; creating the same name twice is a 409, not a
 *        silent duplicate.
 */

function unauthorized() {
   return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })
}

const querySchema = z.object({
   categoryIds: z.string().max(2000).optional(),
   filterable: z.string().optional(),
})

export async function GET(req: Request) {
   if (!adminId(req)) return unauthorized()

   try {
      const { searchParams } = new URL(req.url)
      const query = querySchema.parse({
         categoryIds: searchParams.get('categoryIds') ?? undefined,
         filterable: searchParams.get('filterable') ?? undefined,
      })
      const categoryIds = (query.categoryIds ?? '')
         .split(',')
         .map((part) => part.trim())
         .filter(Boolean)

      const attributes = await prisma.attributeDefinition.findMany({
         where: {
            isActive: true,
            ...(query.filterable === 'true' ? { isFilterable: true } : {}),
            ...(categoryIds.length > 0
               ? { categories: { some: { categoryId: { in: categoryIds } } } }
               : {}),
         },
         include: {
            options: { orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }] },
            categories: { select: { categoryId: true, isRequired: true } },
            group: { select: { id: true, name: true, sortOrder: true } },
         },
         orderBy: [{ name: 'asc' }],
      })

      return NextResponse.json(attributes, {
         headers: { 'Cache-Control': 'private, no-store' },
      })
   } catch (error) {
      if (error instanceof ZodError) {
         return NextResponse.json({ message: 'INVALID_QUERY' }, { status: 400 })
      }
      console.error('[ADMIN_ATTRIBUTES_GET]', error)
      return NextResponse.json(
         { message: 'ATTRIBUTES_READ_FAILED' },
         { status: 500 }
      )
   }
}

export async function POST(req: Request) {
   if (!adminId(req)) return unauthorized()

   try {
      const input = attributeDefinitionCreateSchema.parse(await req.json())
      const categoryIds = [
         ...new Set(input.categoryIds),
      ]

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

      const groupError = await verifyGroupExists(input.groupId)
      if (groupError) return groupError

      const taken = await prisma.attributeDefinition.findMany({
         select: { key: true },
      })
      const key =
         input.key ?? normalizeAttributeKey(input.name, taken.map((row) => row.key))

      const attribute = await prisma.attributeDefinition.create({
         data: {
            name: input.name,
            key,
            type: input.type,
            unit: input.type === 'NUMBER' ? (input.unit ?? null) : null,
            isFilterable: input.isFilterable ?? false,
            isRequired: input.isRequired ?? false,
            showOnProductPage: input.showOnProductPage ?? true,
            groupId: input.groupId ?? null,
            isGlobal: input.isGlobal ?? false,
            ...(input.options && input.options.length > 0
               ? {
                    options: {
                       create: input.options.map((option, index) => ({
                          label: option.label,
                          value: option.value,
                          colorCode: option.colorCode ?? null,
                          sortOrder: index,
                       })),
                    },
                 }
               : {}),
            ...(categoryIds.length > 0
               ? {
                    categories: {
                       create: categoryIds.map((categoryId) => ({ categoryId })),
                    },
                 }
               : {}),
         },
         include: {
            options: { orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }] },
            categories: { select: { categoryId: true, isRequired: true } },
            group: { select: { id: true, name: true, sortOrder: true } },
         },
      })

      revalidateTag(CATALOG_TAG, { expire: 0 })
      return NextResponse.json(attribute, { status: 201 })
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_ATTRIBUTE' },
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
            { message: 'ATTRIBUTE_KEY_EXISTS' },
            { status: 409 }
         )
      }
      console.error('[ADMIN_ATTRIBUTES_POST]', error)
      return NextResponse.json(
         { message: 'ATTRIBUTE_CREATE_FAILED' },
         { status: 500 }
      )
   }
}
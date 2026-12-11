import { CATALOG_TAG } from '@/lib/catalog'
import { requirePermission, forbidden } from '@/lib/require-permission'
import prisma from '@/lib/prisma'
import { revalidateTag } from 'next/cache'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

/**
 * `/api/admin/attribute-groups`
 *
 * GET  — every section with a count of the attributes in it, for the group
 *        manager and the attribute form's picker.
 * POST — create a section. Names are unique: two «صفحه‌نمایش» sections would
 *        render as two identical headings on the same product page.
 */

const createSchema = z.object({
   name: z.string().trim().min(2).max(60),
   sortOrder: z.number().int().min(0).max(1000).optional(),
   isActive: z.boolean().optional(),
})

const isUniqueViolation = (error: unknown): boolean =>
   typeof error === 'object' &&
   error !== null &&
   'code' in error &&
   error.code === 'P2002'

export async function GET(req: Request) {
   if (!(await requirePermission(req, 'attribute-groups', 'read'))) return forbidden()

   try {
      const groups = await prisma.attributeGroup.findMany({
         select: {
            id: true,
            name: true,
            sortOrder: true,
            isActive: true,
            _count: { select: { definitions: true } },
         },
         orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      })

      return NextResponse.json(groups)
   } catch (error) {
      console.error('[ADMIN_ATTRIBUTE_GROUPS_GET]', error)
      return NextResponse.json(
         { message: 'ATTRIBUTE_GROUPS_READ_FAILED' },
         { status: 500 }
      )
   }
}

export async function POST(req: Request) {
   if (!(await requirePermission(req, 'attribute-groups', 'write'))) return forbidden()

   try {
      const input = createSchema.parse(await req.json())

      const existing = await prisma.attributeGroup.findUnique({
         where: { name: input.name },
         select: { id: true },
      })
      if (existing) {
         return NextResponse.json(
            { message: 'ATTRIBUTE_GROUP_NAME_EXISTS' },
            { status: 409 }
         )
      }

      /* New sections go last unless the caller places them; `NaN` from an
         empty table becomes 0 rather than breaking the insert. */
      let sortOrder = input.sortOrder
      if (sortOrder === undefined) {
         const highest = await prisma.attributeGroup.aggregate({
            _max: { sortOrder: true },
         })
         sortOrder = (highest._max.sortOrder ?? -1) + 1
      }

      const group = await prisma.attributeGroup.create({
         data: {
            name: input.name,
            sortOrder,
            isActive: input.isActive ?? true,
         },
         select: { id: true, name: true, sortOrder: true, isActive: true },
      })

      revalidateTag(CATALOG_TAG, { expire: 0 })

      return NextResponse.json(group, { status: 201 })
   } catch (error) {
      if (error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_ATTRIBUTE_GROUP' },
            { status: 422 }
         )
      }
      if (isUniqueViolation(error)) {
         return NextResponse.json(
            { message: 'ATTRIBUTE_GROUP_NAME_EXISTS' },
            { status: 409 }
         )
      }
      console.error('[ADMIN_ATTRIBUTE_GROUPS_POST]', error)
      return NextResponse.json(
         { message: 'ATTRIBUTE_GROUP_CREATE_FAILED' },
         { status: 500 }
      )
   }
}

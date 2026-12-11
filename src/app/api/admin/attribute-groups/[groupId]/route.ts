import { CATALOG_TAG } from '@/lib/catalog'
import { requirePermission, forbidden } from '@/lib/require-permission'
import prisma from '@/lib/prisma'
import { revalidateTag } from 'next/cache'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

/**
 * `/api/admin/attribute-groups/[groupId]`
 *
 * GET    — one section with its attributes.
 * PATCH  — rename, reorder, activate/deactivate.
 * DELETE — remove the section, leaving its attributes ungrouped. The
 *          attributes themselves are never deleted: a section is a view, and
 *          deleting the view must not delete what it showed.
 */

const patchSchema = z
   .object({
      name: z.string().trim().min(2).max(60).optional(),
      sortOrder: z.number().int().min(0).max(1000).optional(),
      isActive: z.boolean().optional(),
   })
   .refine((value) => Object.keys(value).length > 0, {
      message: 'At least one field is required',
   })

const isUniqueViolation = (error: unknown): boolean =>
   typeof error === 'object' &&
   error !== null &&
   'code' in error &&
   error.code === 'P2002'

const isNotFound = (error: unknown): boolean =>
   typeof error === 'object' &&
   error !== null &&
   'code' in error &&
   error.code === 'P2025'

interface RouteContext { params: Promise<{ groupId?: string }> }

export async function GET(req: Request, context: RouteContext) {
   if (!(await requirePermission(req, 'attribute-groups', 'read'))) return forbidden()

   try {
      const { groupId } = await context.params
      if (!groupId) {
         return NextResponse.json(
            { message: 'ATTRIBUTE_GROUP_NOT_FOUND' },
            { status: 400 }
         )
      }

      const group = await prisma.attributeGroup.findUnique({
         where: { id: groupId },
         select: {
            id: true,
            name: true,
            sortOrder: true,
            isActive: true,
            definitions: {
               select: {
                  id: true,
                  name: true,
                  key: true,
                  type: true,
                  _count: { select: { values: true } },
               },
               orderBy: { name: 'asc' },
            },
         },
      })

      if (!group) {
         return NextResponse.json(
            { message: 'ATTRIBUTE_GROUP_NOT_FOUND' },
            { status: 404 }
         )
      }

      return NextResponse.json(group)
   } catch (error) {
      console.error('[ADMIN_ATTRIBUTE_GROUP_GET]', error)
      return NextResponse.json(
         { message: 'ATTRIBUTE_GROUP_READ_FAILED' },
         { status: 500 }
      )
   }
}

export async function PATCH(req: Request, context: RouteContext) {
   if (!(await requirePermission(req, 'attribute-groups', 'write'))) return forbidden()

   try {
      const { groupId } = await context.params
      if (!groupId) {
         return NextResponse.json(
            { message: 'ATTRIBUTE_GROUP_NOT_FOUND' },
            { status: 400 }
         )
      }

      const input = patchSchema.parse(await req.json())

      const group = await prisma.attributeGroup.update({
         where: { id: groupId },
         data: input,
         select: { id: true, name: true, sortOrder: true, isActive: true },
      })

      revalidateTag(CATALOG_TAG, { expire: 0 })

      return NextResponse.json(group)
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
      if (isNotFound(error)) {
         return NextResponse.json(
            { message: 'ATTRIBUTE_GROUP_NOT_FOUND' },
            { status: 404 }
         )
      }
      console.error('[ADMIN_ATTRIBUTE_GROUP_PATCH]', error)
      return NextResponse.json(
         { message: 'ATTRIBUTE_GROUP_UPDATE_FAILED' },
         { status: 500 }
      )
   }
}

export async function DELETE(req: Request, context: RouteContext) {
   if (!(await requirePermission(req, 'attribute-groups', 'write'))) return forbidden()

   try {
      const { groupId } = await context.params
      if (!groupId) {
         return NextResponse.json(
            { message: 'ATTRIBUTE_GROUP_NOT_FOUND' },
            { status: 400 }
         )
      }

      /* Detach first, then delete. The schema already says `onDelete: SetNull`,
         but doing it explicitly means the count below is a real count of the
         attributes this call is about to ungroup, and it stays correct if the
         relation's action is ever changed. */
      const detached = await prisma.attributeDefinition.updateMany({
         where: { groupId },
         data: { groupId: null },
      })

      await prisma.attributeGroup.delete({ where: { id: groupId } })

      revalidateTag(CATALOG_TAG, { expire: 0 })

      return NextResponse.json({
         deleted: true,
         ungrouped: detached.count,
      })
   } catch (error) {
      if (isNotFound(error)) {
         return NextResponse.json(
            { message: 'ATTRIBUTE_GROUP_NOT_FOUND' },
            { status: 404 }
         )
      }
      console.error('[ADMIN_ATTRIBUTE_GROUP_DELETE]', error)
      return NextResponse.json(
         { message: 'ATTRIBUTE_GROUP_DELETE_FAILED' },
         { status: 500 }
      )
   }
}

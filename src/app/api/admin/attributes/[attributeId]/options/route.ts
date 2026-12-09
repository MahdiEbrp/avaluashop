import { CATALOG_TAG } from '@/lib/catalog'
import { attributeOptionInputSchema } from '@/lib/catalog-schemas'
import { MAX_OPTION_VALUES } from '@/lib/variants'
import prisma from '@/lib/prisma'
import { adminId } from '@/lib/require-admin'
import { revalidateTag } from 'next/cache'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

interface RouteContext {
   params: Promise<{ attributeId: string }>
}

/**
 * `/api/admin/attributes/:id/options`
 *
 * POST — add one permitted value to a SELECT/COLOR attribute (the "quick
 * create an option" action inside the product wizard). Duplicate values on
 * the same definition return the existing option (200) instead of a 500 or
 * a silent second row — the wizard can type «مشکی» twice and stay sane.
 *
 * PUT  — replace the whole ordered list (the admin option editor). Ordering
 * is the array's order: the admin reorders with buttons, and sending one
 * list means the server never has to infer which item moved where from a
 * sequence of one-at-a-time PATCHes, each of which can fail halfway.
 *
 * The list is applied in a transaction, and an option that products already
 * reference cannot be dropped — deleting it would leave those products with
 * a value pointing at nothing.
 */

function unauthorized() {
   return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })
}

export async function POST(req: Request, context: RouteContext) {
   if (!adminId(req)) return unauthorized()

   try {
      const { attributeId } = await context.params
      if (!attributeId) {
         return NextResponse.json(
            { message: 'ATTRIBUTE_ID_REQUIRED' },
            { status: 400 }
         )
      }
      const input = attributeOptionInputSchema.parse(await req.json())

      const definition = await prisma.attributeDefinition.findUnique({
         where: { id: attributeId },
         select: { id: true, type: true, isActive: true },
      })
      if (!definition?.isActive) {
         return NextResponse.json(
            { message: 'ATTRIBUTE_NOT_FOUND' },
            { status: 404 }
         )
      }

      const existing = await prisma.attributeOption.findUnique({
         where: {
            definitionId_value: {
               definitionId: attributeId,
               value: input.value,
            },
         },
      })
      if (existing) {
         return NextResponse.json(existing, { status: 200 })
      }

      const count = await prisma.attributeOption.count({
         where: { definitionId: attributeId },
      })
      const option = await prisma.attributeOption.create({
         data: {
            definitionId: attributeId,
            label: input.label,
            value: input.value,
            colorCode: input.colorCode ?? null,
            sortOrder: count,
         },
      })

      revalidateTag(CATALOG_TAG, { expire: 0 })
      return NextResponse.json(option, { status: 201 })
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_OPTION' },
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
            { message: 'OPTION_ALREADY_EXISTS' },
            { status: 409 }
         )
      }
      console.error('[ADMIN_ATTRIBUTE_OPTIONS_POST]', error)
      return NextResponse.json(
         { message: 'OPTION_CREATE_FAILED' },
         { status: 500 }
      )
   }
}
const reorderSchema = z.object({
   options: z
      .array(attributeOptionInputSchema)
      .max(MAX_OPTION_VALUES)
      .refine(
         (options) => {
            const values = options.map((option) => option.value)
            return new Set(values).size === values.length
         },
         { message: 'Duplicate option values' }
      ),
})

export async function PUT(req: Request, context: RouteContext) {
   if (!adminId(req)) return unauthorized()

   try {
      const { attributeId } = await context.params
      if (!attributeId) {
         return NextResponse.json(
            { message: 'ATTRIBUTE_ID_REQUIRED' },
            { status: 400 }
         )
      }
      const input = reorderSchema.parse(await req.json())

      const definition = await prisma.attributeDefinition.findUnique({
         where: { id: attributeId },
         select: { id: true, type: true, isActive: true },
      })
      if (!definition?.isActive) {
         return NextResponse.json(
            { message: 'ATTRIBUTE_NOT_FOUND' },
            { status: 404 }
         )
      }

      const current = await prisma.attributeOption.findMany({
         where: { definitionId: attributeId },
         select: { id: true, _count: { select: { values: true } } },
      })
      const keptIds = new Set(
         input.options
            .map((option) => option.id)
            .filter((id): id is string => typeof id === 'string')
      )
      const dropped = current.filter((option) => !keptIds.has(option.id))
      const droppedInUse = dropped.filter((option) => option._count.values > 0)

      if (droppedInUse.length > 0) {
         return NextResponse.json(
            { message: 'OPTION_IN_USE' },
            { status: 409 }
         )
      }

      /* One transaction: a half-applied reorder would leave the list with
         duplicate `sortOrder` values and no way to tell the intended order. */
      await prisma.$transaction(async (tx) => {
         await tx.attributeOption.deleteMany({
            where: { id: { in: dropped.map((option) => option.id) } },
         })

         for (const [index, option] of input.options.entries()) {
            const data = {
               label: option.label,
               value: option.value,
               colorCode: option.colorCode ?? null,
               sortOrder: index,
            }
            await (option.id && current.some((row) => row.id === option.id) ? tx.attributeOption.update({
                  where: { id: option.id },
                  data,
               }) : tx.attributeOption.create({
                  data: { definitionId: attributeId, ...data },
               }));
         }
      })

      revalidateTag(CATALOG_TAG, { expire: 0 })

      const saved = await prisma.attributeOption.findMany({
         where: { definitionId: attributeId },
         orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
      })

      return NextResponse.json(saved)
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_OPTION' },
            { status: 422 }
         )
      }
      console.error('[ADMIN_ATTRIBUTE_OPTIONS_PUT]', error)
      return NextResponse.json(
         { message: 'OPTION_UPDATE_FAILED' },
         { status: 500 }
      )
   }
}

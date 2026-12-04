import { CATALOG_TAG } from '@/lib/catalog'
import { attributeOptionInputSchema } from '@/lib/catalog-schemas'
import prisma from '@/lib/prisma'
import { adminId } from '@/lib/require-admin'
import { revalidateTag } from 'next/cache'
import { NextResponse } from 'next/server'
import { ZodError } from 'zod'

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
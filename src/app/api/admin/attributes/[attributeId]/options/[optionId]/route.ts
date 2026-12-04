import { CATALOG_TAG } from '@/lib/catalog'
import { attributeOptionInputSchema } from '@/lib/catalog-schemas'
import prisma from '@/lib/prisma'
import { adminId } from '@/lib/require-admin'
import { revalidateTag } from 'next/cache'
import { NextResponse } from 'next/server'
import { ZodError } from 'zod'

interface RouteContext {
   params: Promise<{ attributeId: string; optionId: string }>
}

/**
 * `/api/admin/attributes/:id/options/:optionId`
 *
 * PATCH  — rename the label / change the color code.
 * DELETE — refused (409 OPTION_IN_USE) while any product or variant still
 *          references the option, so no product page ever renders a spec row
 *          with a dangling value.
 */

function unauthorized() {
   return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })
}

export async function PATCH(req: Request, context: RouteContext) {
   if (!adminId(req)) return unauthorized()

   try {
      const { attributeId, optionId } = await context.params
      if (!attributeId || !optionId) {
         return NextResponse.json(
            { message: 'ATTRIBUTE_ID_REQUIRED' },
            { status: 400 }
         )
      }
      const input = attributeOptionInputSchema.parse(await req.json())

      const option = await prisma.attributeOption.findFirst({
         where: { id: optionId, definitionId: attributeId },
         select: { id: true },
      })
      if (!option) {
         return NextResponse.json(
            { message: 'OPTION_NOT_FOUND' },
            { status: 404 }
         )
      }

      const updated = await prisma.attributeOption.update({
         where: { id: optionId },
         data: {
            label: input.label,
            ...(input.colorCode === undefined
               ? {}
               : { colorCode: input.colorCode }),
         },
      })
      revalidateTag(CATALOG_TAG, { expire: 0 })
      return NextResponse.json(updated)
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_OPTION' },
            { status: 400 }
         )
      }
      console.error('[ADMIN_ATTRIBUTE_OPTION_PATCH]', error)
      return NextResponse.json(
         { message: 'OPTION_UPDATE_FAILED' },
         { status: 500 }
      )
   }
}

export async function DELETE(req: Request, context: RouteContext) {
   if (!adminId(req)) return unauthorized()

   try {
      const { attributeId, optionId } = await context.params
      if (!attributeId || !optionId) {
         return NextResponse.json(
            { message: 'ATTRIBUTE_ID_REQUIRED' },
            { status: 400 }
         )
      }
      const option = await prisma.attributeOption.findFirst({
         where: { id: optionId, definitionId: attributeId },
         select: { id: true },
      })
      if (!option) {
         return NextResponse.json(
            { message: 'OPTION_NOT_FOUND' },
            { status: 404 }
         )
      }

      const inUse = await prisma.productAttributeValue.count({
         where: { optionId },
      })
      if (inUse > 0) {
         return NextResponse.json(
            { message: 'OPTION_IN_USE' },
            { status: 409 }
         )
      }

      await prisma.attributeOption.delete({ where: { id: optionId } })
      revalidateTag(CATALOG_TAG, { expire: 0 })
      return NextResponse.json({ deleted: true })
   } catch (error) {
      console.error('[ADMIN_ATTRIBUTE_OPTION_DELETE]', error)
      return NextResponse.json(
         { message: 'OPTION_DELETE_FAILED' },
         { status: 500 }
      )
   }
}
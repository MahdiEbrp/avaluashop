import prisma from '@/lib/prisma'
import { adminId } from '@/lib/require-admin'
import { getErrorResponse } from '@/lib/utils'
import { revalidatePath } from 'next/cache'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

const reorderSchema = z.object({
   items: z
      .array(
         z.object({
            id: z.string().min(1),
            sortOrder: z.number().int().min(0).max(100_000),
         })
      )
      .min(1)
      .max(500),
})

function unauthorized() {
   return getErrorResponse(401, 'UNAUTHORIZED')
}

/** Persists banner ordering in one transaction. */
export async function PATCH(req: Request) {
   if (!adminId(req)) return unauthorized()

   try {
      const { items } = reorderSchema.parse(await req.json())
      const ids = items.map((item) => item.id)
      if (new Set(ids).size !== ids.length) {
         return getErrorResponse(400, 'DUPLICATE_BANNER')
      }
      const found = await prisma.banner.count({
         where: { id: { in: ids } },
      })
      if (found !== ids.length) {
         return getErrorResponse(404, 'BANNER NOT FOUND')
      }

      await prisma.$transaction(
         items.map((item) =>
            prisma.banner.update({
               where: { id: item.id },
               data: { sortOrder: item.sortOrder },
            })
         )
      )

      revalidatePath('/')
      return NextResponse.json({ updated: items.length })
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         if (error instanceof ZodError) {
            return getErrorResponse(400, 'INVALID REORDER', error)
         }
         return getErrorResponse(400, 'INVALID REORDER')
      }
      console.error('[BANNERS_REORDER]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

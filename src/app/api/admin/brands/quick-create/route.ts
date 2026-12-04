import { CATALOG_TAG } from '@/lib/catalog'
import { mediaUrlSchema } from '@/lib/cloudinary'
import prisma from '@/lib/prisma'
import { adminId } from '@/lib/require-admin'
import { revalidateTag } from 'next/cache'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

/**
 * `POST /api/admin/brands/quick-create`
 *
 * The wizard's "brand not in the list? create it" action. Find-or-create by
 * title: if a brand with the same title already exists (exact match, trimmed,
 * case-insensitive) it is returned with `created: false` and NO duplicate is
 * written — the wizard can then select it without leaving the product form.
 * A concurrent double-submit is handled via the unique title constraint: the
 * loser of the race re-reads the winner's row.
 */

const quickCreateSchema = z.object({
   title: z.string().trim().min(2).max(100),
   description: z.string().trim().max(500).optional().nullable(),
   logo: mediaUrlSchema.optional().nullable(),
})

function unauthorized() {
   return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })
}

export async function POST(req: Request) {
   if (!adminId(req)) return unauthorized()

   /* Declared outside the try so the P2002 race handler can re-read by the
      same title the request asked for. */
   let title = ''

   try {
      const input = quickCreateSchema.parse(await req.json())
      title = input.title

      const existing = await prisma.brand.findFirst({
         where: { title: { equals: title, mode: 'insensitive' } },
      })
      if (existing) {
         return NextResponse.json({ ...existing, created: false })
      }

      const brand = await prisma.brand.create({
         data: {
            title: input.title,
            description: input.description ?? null,
            logo: input.logo ?? null,
         },
      })
      revalidateTag(CATALOG_TAG, { expire: 0 })
      return NextResponse.json({ ...brand, created: true }, { status: 201 })
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json({ message: 'INVALID_BRAND' }, { status: 400 })
      }
      if (
         title &&
         typeof error === 'object' &&
         error !== null &&
         'code' in error &&
         error.code === 'P2002'
      ) {
         /* Lost a race with a parallel submit: return the winner. */
         const existing = await prisma.brand.findFirst({
            where: { title: { equals: title, mode: 'insensitive' } },
         })
         if (existing) {
            return NextResponse.json({ ...existing, created: false })
         }
      }
      console.error('[ADMIN_BRANDS_QUICK_CREATE]', error)
      return NextResponse.json(
         { message: 'BRAND_CREATE_FAILED' },
         { status: 500 }
      )
   }
}
import prisma from '@/lib/prisma'
import { adminId } from '@/lib/require-admin'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

const patchSchema = z
   .object({
      title: z.string().trim().min(2).max(80).optional(),
      rate: z.number().min(0).max(1).optional(),
      appliesToShipping: z.boolean().optional(),
      isActive: z.boolean().optional(),
      priority: z.number().int().min(0).max(10_000).optional(),
   })
   .refine((value) => Object.keys(value).length > 0, {
      message: 'EMPTY_PATCH',
   })

interface Context {
   params: Promise<{ taxRateId: string }>
}

function isAdmin(req: Request) {
   return Boolean(adminId(req))
}

export async function PATCH(req: Request, { params }: Context) {
   if (!isAdmin(req))
      return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })
   const { taxRateId } = await params

   try {
      const input = patchSchema.parse(await req.json())
      const current = await prisma.taxRate.findUnique({
         where: { id: taxRateId },
      })
      if (!current)
         return NextResponse.json(
            { message: 'TAX_RATE_NOT_FOUND' },
            { status: 404 }
         )

      const rate = await prisma.taxRate.update({
         where: { id: taxRateId },
         data: input,
      })
      return NextResponse.json(rate)
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_TAX_RATE' },
            { status: 400 }
         )
      }
      console.error('[ADMIN_TAX_RATE_PATCH]', error)
      return NextResponse.json(
         { message: 'TAX_RATE_SAVE_FAILED' },
         { status: 500 }
      )
   }
}

export async function DELETE(req: Request, { params }: Context) {
   if (!isAdmin(req))
      return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })
   const { taxRateId } = await params

   try {
      const existing = await prisma.taxRate.findUnique({
         where: { id: taxRateId },
      })
      if (!existing)
         return NextResponse.json(
            { message: 'TAX_RATE_NOT_FOUND' },
            { status: 404 }
         )

      /* Soft disable, for the same reason shipping uses one: a rate that once
         applied to an order must stay readable for that order's history. */
      const rate = await prisma.taxRate.update({
         where: { id: taxRateId },
         data: { isActive: false },
      })
      return NextResponse.json({ deleted: true, rate })
   } catch (error) {
      console.error('[ADMIN_TAX_RATE_DELETE]', error)
      return NextResponse.json(
         { message: 'TAX_RATE_DELETE_FAILED' },
         { status: 500 }
      )
   }
}

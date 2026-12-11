import prisma from '@/lib/prisma'
import { requirePermission, forbidden } from '@/lib/require-permission'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

/* `rate` is a fraction, not a percentage: 0.09 is 9%. Bounded at 1 so a
   mistyped `9` cannot become a 900% tax. */
const taxRateSchema = z.object({
   title: z.string().trim().min(2).max(80),
   rate: z.number().min(0).max(1),
   appliesToShipping: z.boolean().default(true),
   isActive: z.boolean().default(true),
   priority: z.number().int().min(0).max(10_000).default(0),
})

async function isAdmin(req: Request) {
   return Boolean(await requirePermission(req, 'tax-rates', 'write'))
}

export async function GET(req: Request) {
   if (!(await isAdmin(req)))
      return forbidden()

   try {
      const rates = await prisma.taxRate.findMany({
         orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
      })
      return NextResponse.json(rates, {
         headers: { 'Cache-Control': 'no-store' },
      })
   } catch (error) {
      console.error('[ADMIN_TAX_RATES_GET]', error)
      return NextResponse.json(
         { message: 'TAX_RATES_READ_FAILED' },
         { status: 500 }
      )
   }
}

export async function POST(req: Request) {
   if (!(await isAdmin(req)))
      return forbidden()

   try {
      const input = taxRateSchema.parse(await req.json())
      const rate = await prisma.taxRate.create({ data: input })
      return NextResponse.json(rate, { status: 201 })
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_TAX_RATE' },
            { status: 400 }
         )
      }
      console.error('[ADMIN_TAX_RATES_POST]', error)
      return NextResponse.json(
         { message: 'TAX_RATE_SAVE_FAILED' },
         { status: 500 }
      )
   }
}

import { MAX_TOMAN } from '@/lib/money'
import prisma from '@/lib/prisma'
import { adminId } from '@/lib/require-admin'
import messages from '@/message/fa.json'
import { createTranslator } from 'next-intl'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

const apiT = createTranslator({ locale: 'fa', messages, namespace: 'api' })

/* Lowercase letters and digits, single hyphens between them, no leading or
   trailing hyphen. Written without nested quantifiers. */
function isValidMethodCode(code: string) {
   return !code.startsWith('-') && !code.endsWith('-') && !code.includes('--')
}

const methodSchema = z
   .object({
      code: z
         .string()
         .trim()
         .min(2)
         .max(40)
         .regex(/^[a-z0-9-]+$/)
         .refine(isValidMethodCode, apiT('invalidShippingMethodCode')),
      title: z.string().trim().min(2).max(100),
      description: z.string().trim().max(500).optional().nullable(),
      /* `CarrierCalculated` became creatable when the carrier adapters landed:
         before that the type existed in the schema and every row using it was
         unquotable, so the API refused to make one. */
      type: z.enum(['FlatRate', 'Free', 'FreeAbove', 'CarrierCalculated']),
      amount: z.number().int().min(0).max(MAX_TOMAN),
      freeAbove: z.number().int().min(0).max(MAX_TOMAN).nullable().optional(),
      isActive: z.boolean().default(true),
      sortOrder: z.number().int().min(0).max(10_000).default(0),
      allowedCities: z
         .array(z.string().trim().min(1).max(80))
         .max(200)
         .default([]),
      /* Which carrier prices this method. Only meaningful for
         `CarrierCalculated`, and required for it — a carrier method that names
         no carrier is a row nothing can quote. */
      carrierId: z.string().trim().min(1).max(40).nullable().optional(),
   })
   .superRefine((value, ctx) => {
      if (value.type === 'FreeAbove' && value.freeAbove == null) {
         ctx.addIssue({
            code: 'custom',
            path: ['freeAbove'],
            message: 'FREE_THRESHOLD_REQUIRED',
         })
      }
      if (value.type === 'CarrierCalculated' && !value.carrierId) {
         ctx.addIssue({
            code: 'custom',
            path: ['carrierId'],
            message: 'CARRIER_REQUIRED',
         })
      }
      if (value.type !== 'CarrierCalculated' && value.carrierId) {
         ctx.addIssue({
            code: 'custom',
            path: ['carrierId'],
            message: 'CARRIER_NOT_APPLICABLE',
         })
      }
   })

function isAdmin(req: Request) {
   return Boolean(adminId(req))
}

export async function GET(req: Request) {
   if (!isAdmin(req))
      return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })

   try {
      const methods = await prisma.shippingMethod.findMany({
         orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
         include: {
            carrier: {
               select: {
                  id: true,
                  code: true,
                  title: true,
                  isActive: true,
                  mode: true,
               },
            },
            _count: { select: { orders: true } },
         },
      })
      return NextResponse.json(methods, {
         headers: { 'Cache-Control': 'no-store' },
      })
   } catch (error) {
      console.error('[ADMIN_SHIPPING_METHODS_GET]', error)
      return NextResponse.json(
         { message: 'SHIPPING_METHODS_READ_FAILED' },
         { status: 500 }
      )
   }
}

export async function POST(req: Request) {
   if (!isAdmin(req))
      return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })

   try {
      const input = methodSchema.parse(await req.json())
      if (input.type !== 'FreeAbove' && input.freeAbove != null) {
         return NextResponse.json(
            { message: 'FREE_THRESHOLD_NOT_APPLICABLE' },
            { status: 400 }
         )
      }

      /* A carrier method's price is whatever the adapter quotes at checkout;
         the stored `amount` is ignored for that type and is written as zero so
         nobody reading the row mistakes it for a quote. */
      const method = await prisma.shippingMethod.create({
         data: {
            ...input,
            carrierId: input.type === 'CarrierCalculated' ? input.carrierId : null,
            amount:
               input.type === 'Free' || input.type === 'CarrierCalculated'
                  ? 0
                  : input.amount,
            /* Absent, `null` and a blank string all mean "this method has no
               description", and the column stores `null` for that rather than an
               empty string. */
            description: input.description || null,
            freeAbove: input.type === 'FreeAbove' ? input.freeAbove : null,
            allowedCities: [
               ...new Set(
                  input.allowedCities.map((city) => city.trim()).filter(Boolean)
               ),
            ],
         },
      })
      return NextResponse.json(method, { status: 201 })
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_SHIPPING_METHOD' },
            { status: 400 }
         )
      }
      if (
         error &&
         typeof error === 'object' &&
         'code' in error &&
         error.code === 'P2002'
      ) {
         return NextResponse.json(
            { message: 'SHIPPING_METHOD_CODE_EXISTS' },
            { status: 409 }
         )
      }
      console.error('[ADMIN_SHIPPING_METHODS_POST]', error)
      return NextResponse.json(
         { message: 'SHIPPING_METHOD_SAVE_FAILED' },
         { status: 500 }
      )
   }
}

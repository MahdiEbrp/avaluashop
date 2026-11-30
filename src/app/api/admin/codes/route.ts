import { MAX_TOMAN } from '@/lib/money'
import prisma from '@/lib/prisma'
import { adminId } from '@/lib/require-admin'
import messages from '@/message/fa.json'
import { createTranslator } from 'next-intl'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

const apiT = createTranslator({ locale: 'fa', messages, namespace: 'api' })

const codeSchema = z
   .string()
   .trim()
   .min(3)
   .max(40)
   .regex(/^[A-Z0-9_-]+$/)

const createSchema = z
   .object({
      code: z
         .string()
         .trim()
         .min(3)
         .max(40)
         .transform((value) => value.toUpperCase())
         .pipe(codeSchema),
      description: z.string().trim().max(240).optional().nullable(),
      percent: z.number().int().min(1).max(100),
      stock: z.number().int().min(0).max(1_000_000),
      maxDiscountAmount: z.number().int().positive().max(MAX_TOMAN),
      /* Optional so the admin panel can save a code before the operator thinks
         about floors and caps; the defaults are the safe ones (no floor, one
         redemption per customer). */
      minOrderAmount: z.number().int().min(0).max(MAX_TOMAN).optional(),
      maxUsesPerUser: z.number().int().min(0).max(1000).optional(),
      startDate: z.iso.datetime().transform((value) => new Date(value)),
      endDate: z.iso.datetime().transform((value) => new Date(value)),
   })
   .refine((value) => value.endDate > value.startDate, {
      message: apiT('discountCodeEndAfterStart'),
      path: ['endDate'],
   })

function authorized(req: Request) {
   return Boolean(adminId(req))
}

function invalidBody() {
   return NextResponse.json(
      { message: 'INVALID_DISCOUNT_CODE' },
      { status: 400 }
   )
}

export async function GET(req: Request) {
   if (!authorized(req)) {
      return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })
   }

   try {
      const codes = await prisma.discountCode.findMany({
         orderBy: { createdAt: 'desc' },
         select: {
            id: true,
            code: true,
            description: true,
            percent: true,
            stock: true,
            maxDiscountAmount: true,
            minOrderAmount: true,
            maxUsesPerUser: true,
            startDate: true,
            endDate: true,
            createdAt: true,
            _count: { select: { order: true } },
         },
      })

      return NextResponse.json(codes, {
         headers: { 'Cache-Control': 'private, no-store' },
      })
   } catch (error) {
      console.error('[ADMIN_DISCOUNT_CODES_GET]', error)
      return NextResponse.json(
         { message: 'DISCOUNT_CODES_READ_FAILED' },
         { status: 500 }
      )
   }
}

export async function POST(req: Request) {
   if (!authorized(req)) {
      return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })
   }

   try {
      const input = createSchema.parse(await req.json())

      const code = await prisma.discountCode.create({
         data: {
            code: input.code,
            description: input.description ?? null,
            percent: input.percent,
            stock: input.stock,
            maxDiscountAmount: input.maxDiscountAmount,
            ...(input.minOrderAmount === undefined
               ? {}
               : { minOrderAmount: input.minOrderAmount }),
            ...(input.maxUsesPerUser === undefined
               ? {}
               : { maxUsesPerUser: input.maxUsesPerUser }),
            startDate: input.startDate,
            endDate: input.endDate,
         },
         select: {
            id: true,
            code: true,
            description: true,
            percent: true,
            stock: true,
            maxDiscountAmount: true,
            minOrderAmount: true,
            maxUsesPerUser: true,
            startDate: true,
            endDate: true,
            createdAt: true,
         },
      })

      return NextResponse.json(code, { status: 201 })
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError)
         return invalidBody()
      if (
         typeof error === 'object' &&
         error !== null &&
         'code' in error &&
         error.code === 'P2002'
      ) {
         return NextResponse.json(
            { message: 'DISCOUNT_CODE_ALREADY_EXISTS' },
            { status: 409 }
         )
      }
      console.error('[ADMIN_DISCOUNT_CODES_POST]', error)
      return NextResponse.json(
         { message: 'DISCOUNT_CODE_CREATE_FAILED' },
         { status: 500 }
      )
   }
}

import {
   PROVIDER_SELECT,
   type ProviderRow,
   credentialRejection,
   credentialsReadable,
   sealMerchantKey,
   serializeProvider,
} from '@/lib/admin/payment-providers'
import prisma from '@/lib/prisma'
import { adminId } from '@/lib/require-admin'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

const providerSchema = z.object({
   title: z.string().trim().min(2).max(80),
   description: z.string().trim().max(500).nullable().optional(),
   websiteUrl: z.url().max(300).nullable().optional(),
   isActive: z.boolean().default(false),
   sandbox: z.boolean().default(true),
   merchantKey: z.string().trim().max(500).optional(),
})

function isAdmin(req: Request) {
   return Boolean(adminId(req))
}

export async function GET(req: Request) {
   if (!isAdmin(req))
      return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })

   try {
      const providers = await prisma.paymentProvider.findMany({
         orderBy: [{ isActive: 'desc' }, { title: 'asc' }],
         select: { ...PROVIDER_SELECT, _count: { select: { orders: true } } },
      })
      return NextResponse.json(
         providers.map((provider: ProviderRow) => serializeProvider(provider)),
         { headers: { 'Cache-Control': 'no-store' } }
      )
   } catch (error) {
      console.error('[ADMIN_PAYMENT_PROVIDERS_GET]', error)
      return NextResponse.json(
         { message: 'PAYMENT_PROVIDERS_READ_FAILED' },
         { status: 500 }
      )
   }
}

export async function POST(req: Request) {
   if (!isAdmin(req))
      return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })

   try {
      const input = providerSchema.parse(await req.json())

      const credentialsEncrypted = sealMerchantKey(input.merchantKey, null)
      if (input.merchantKey && credentialsEncrypted === null) {
         return credentialRejection()
      }
      if (input.isActive && !credentialsReadable(credentialsEncrypted)) {
         return credentialRejection()
      }

      const provider = await prisma.paymentProvider.create({
         data: {
            title: input.title,
            description: input.description ?? null,
            websiteUrl: input.websiteUrl ?? null,
            isActive: input.isActive,
            /* `code` stays null: only a provider with a registered adapter
               (TabaPay) may claim the stable code, or settings resolution
               would start pointing at a gateway the shop cannot charge on. */
            code: null,
            settings: { sandbox: input.sandbox },
            credentialsEncrypted,
            ...(input.merchantKey
               ? { credentialsUpdatedAt: new Date() }
               : {}),
         },
         select: { ...PROVIDER_SELECT, _count: { select: { orders: true } } },
      })
      return NextResponse.json(serializeProvider(provider), { status: 201 })
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_PAYMENT_PROVIDER' },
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
            { message: 'PAYMENT_PROVIDER_TITLE_EXISTS' },
            { status: 409 }
         )
      }
      console.error('[ADMIN_PAYMENT_PROVIDERS_POST]', error)
      return NextResponse.json(
         { message: 'PAYMENT_PROVIDER_SAVE_FAILED' },
         { status: 500 }
      )
   }
}

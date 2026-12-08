import {
   PROVIDER_SELECT,
   type ProviderRow,
   credentialRejection,
   sealMerchantKey,
   serializeProvider,
} from '@/lib/admin/payment-providers'
import prisma from '@/lib/prisma'
import { adminId } from '@/lib/require-admin'
import { PAYMENT_ADAPTER_CODES } from '@/lib/providers/payment'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

const providerSchema = z.object({
   title: z.string().trim().min(2).max(80),
   description: z.string().trim().max(500).nullable().optional(),
   websiteUrl: z.url().max(300).nullable().optional(),
   isActive: z.boolean().default(false),
   sandbox: z.boolean().default(true),
   merchantKey: z.string().trim().max(500).optional(),
   /**
    * Which registered adapter serves this row.
    *
    * This is the field whose absence was the bug: `code` was hard-coded to
    * `null`, so a provider created through this endpoint could never be resolved
    * by the payment route — which looks the row up by `code = 'tabapay'` — and a
    * fresh install could not take a payment at all. The adapter is now chosen
    * explicitly, and only a code from `PAYMENT_ADAPTER_CODES` is accepted, so a
    * row cannot claim an adapter the shop does not have.
    */
   code: z.enum(PAYMENT_ADAPTER_CODES),
   /** `Fake` records a settlement locally instead of charging a card. */
   mode: z.enum(['Live', 'Fake']).default('Live'),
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

      /* A fake adapter has no credentials to protect: it never leaves the
         process. Requiring a merchant key for it would be a lie about what the
         key is for, and would stop a development install from switching the
         gateway on at all. */
      const needsCredentials = input.mode === 'Live'
      if (needsCredentials && !input.merchantKey) {
         return credentialRejection()
      }

      const credentialsEncrypted = sealMerchantKey(input.merchantKey, null)
      if (input.merchantKey && credentialsEncrypted === null) {
         return credentialRejection()
      }
      /* No third check here. A key that sealed is a key that reads: both go
         through the same `encryptionKey()`, so "sealed but unreadable" cannot
         happen on the create path — the earlier `credentialsEncrypted === null`
         check is what catches a missing or broken server key. Re-asking the
         question produced an unreachable branch, and an active *fake* row (which
         has no key by design) must not be refused by it. */

      const provider = await prisma.paymentProvider.create({
         data: {
            title: input.title,
            description: input.description ?? null,
            websiteUrl: input.websiteUrl ?? null,
            isActive: input.isActive,
            code: input.code,
            mode: input.mode,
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

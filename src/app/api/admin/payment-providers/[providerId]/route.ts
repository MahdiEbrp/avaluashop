import {
   PENDING_PAYMENT_WINDOW_MS,
   PROVIDER_SELECT,
   PendingPaymentsError,
   credentialRejection,
   credentialsReadable,
   sealMerchantKey,
   serializeProvider,
   withSandbox,
} from '@/lib/admin/payment-providers'
import prisma from '@/lib/prisma'
import { adminId } from '@/lib/require-admin'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

const patchSchema = z
   .object({
      title: z.string().trim().min(2).max(80).optional(),
      description: z.string().trim().max(500).nullable().optional(),
      websiteUrl: z.url().max(300).nullable().optional(),
      isActive: z.boolean().optional(),
      sandbox: z.boolean().optional(),
      merchantKey: z.string().trim().max(500).optional(),
   })
   .refine((value) => Object.keys(value).length > 0, {
      message: 'EMPTY_PATCH',
   })

interface Context {
   params: Promise<{ providerId: string }>
}

function isAdmin(req: Request) {
   return Boolean(adminId(req))
}

export async function PATCH(req: Request, { params }: Context) {
   if (!isAdmin(req))
      return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })
   const { providerId } = await params

   try {
      const input = patchSchema.parse(await req.json())

      const existing = await prisma.paymentProvider.findUnique({
         where: { id: providerId },
         select: PROVIDER_SELECT,
      })
      if (!existing)
         return NextResponse.json(
            { message: 'PAYMENT_PROVIDER_NOT_FOUND' },
            { status: 404 }
         )

      const credentialsEncrypted = sealMerchantKey(
         input.merchantKey,
         existing.credentialsEncrypted
      )
      if (input.merchantKey && credentialsEncrypted === null) {
         return credentialRejection()
      }

      const nextActive = input.isActive ?? existing.isActive
      /* Switching a live gateway on requires a key the server can actually
         decrypt; switching it off never does. A fake has no key by design, so it
         is exempt — the same rule `POST` applies, for the same reason: without it
         the local gateway cannot be switched on at all. */
      if (
         nextActive &&
         existing.mode === 'Live' &&
         !credentialsReadable(credentialsEncrypted)
      ) {
         return credentialRejection()
      }

      /* Only a change that can break in-flight checkouts needs the guard: a
         rename or a description edit is harmless while a payment is open. */
      const gatewayChanged =
         Boolean(input.merchantKey) ||
         (input.sandbox !== undefined &&
            input.sandbox !== serializeProvider(existing).sandbox) ||
         nextActive !== existing.isActive

      const provider = await prisma.$transaction(async (tx) => {
         if (gatewayChanged) {
            const pending = await tx.payment.count({
               where: {
                  providerId: existing.id,
                  status: 'Processing',
                  createdAt: {
                     gte: new Date(Date.now() - PENDING_PAYMENT_WINDOW_MS),
                  },
               },
            })
            if (pending > 0) throw new PendingPaymentsError()
         }

         const data = {
            ...(input.title === undefined ? {} : { title: input.title }),
            ...(input.description === undefined
               ? {}
               : { description: input.description }),
            ...(input.websiteUrl === undefined
               ? {}
               : { websiteUrl: input.websiteUrl }),
            ...(input.isActive === undefined ? {} : { isActive: input.isActive }),
            ...(input.sandbox === undefined
               ? {}
               : { settings: withSandbox(existing.settings, input.sandbox) }),
            credentialsEncrypted,
            ...(input.merchantKey
               ? { credentialsUpdatedAt: new Date() }
               : {}),
         }

         return tx.paymentProvider.update({
            where: { id: providerId },
            data,
            select: {
               ...PROVIDER_SELECT,
               _count: { select: { orders: true } },
            },
         })
      })

      return NextResponse.json(serializeProvider(provider))
   } catch (error) {
      if (error instanceof PendingPaymentsError) {
         return NextResponse.json(
            { message: 'GATEWAY_HAS_PENDING_TRANSACTIONS' },
            { status: 409 }
         )
      }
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
      console.error('[ADMIN_PAYMENT_PROVIDER_PATCH]', error)
      return NextResponse.json(
         { message: 'PAYMENT_PROVIDER_SAVE_FAILED' },
         { status: 500 }
      )
   }
}

export async function DELETE(req: Request, { params }: Context) {
   if (!isAdmin(req))
      return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })
   const { providerId } = await params

   try {
      const existing = await prisma.paymentProvider.findUnique({
         where: { id: providerId },
         select: { id: true },
      })
      if (!existing)
         return NextResponse.json(
            { message: 'PAYMENT_PROVIDER_NOT_FOUND' },
            { status: 404 }
         )

      /* Soft disable: `Payment` rows point here, and deleting the row would
         orphan every historical charge. */
      const provider = await prisma.paymentProvider.update({
         where: { id: providerId },
         data: { isActive: false },
         select: { ...PROVIDER_SELECT, _count: { select: { orders: true } } },
      })
      return NextResponse.json({
         deleted: true,
         provider: serializeProvider(provider),
      })
   } catch (error) {
      console.error('[ADMIN_PAYMENT_PROVIDER_DELETE]', error)
      return NextResponse.json(
         { message: 'PAYMENT_PROVIDER_DELETE_FAILED' },
         { status: 500 }
      )
   }
}

import prisma from '@/lib/prisma'
import { adminId } from '@/lib/require-admin'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

/* Tax lives in `/admin/tax` and the gateway in `/admin/gateways`. What is
   left here is the store-level identity: the currency every amount is
   written in. Keeping one field in one place is the whole point of the
   split — a second editor for `taxRate` was how the two drifted. */
const updateSchema = z.object({
   currency: z.literal('IRT'),
})

function isAdminRequest(req: Request) {
   // src/proxy.ts verifies the signed JWT and the admin role, and overwrites
   // any client-supplied X-USER-ID before forwarding this header.
   return Boolean(adminId(req))
}

export async function GET(req: Request) {
   if (!isAdminRequest(req)) {
      return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })
   }

   try {
      const [store, money, providerCount] = await Promise.all([
         prisma.storeSetting.upsert({
            where: { id: 'default' },
            create: { id: 'default' },
            update: {},
         }),
         prisma.$transaction([
            prisma.taxRate.count({ where: { isActive: true } }),
            prisma.paymentProvider.count({ where: { isActive: true } }),
         ]),
         prisma.paymentProvider.count(),
      ])

      return NextResponse.json({
         currency: store.currency,
         /* The two summary counts let this page point at the new screens with
            a real number instead of an empty link. */
         activeTaxRates: money[0],
         activeGateways: money[1],
         gatewayCount: providerCount,
      })
   } catch (error) {
      console.error('[ADMIN_SETTINGS_GET]', error)
      return NextResponse.json(
         { message: 'SETTINGS_READ_FAILED' },
         { status: 500 }
      )
   }
}

export async function PUT(req: Request) {
   if (!isAdminRequest(req)) {
      return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })
   }

   try {
      const input = updateSchema.parse(await req.json())

      await prisma.storeSetting.upsert({
         where: { id: 'default' },
         create: { id: 'default', currency: input.currency },
         update: { currency: input.currency },
      })

      return NextResponse.json({ saved: true })
   } catch (error) {
      /* A malformed body is a client error, not a server fault. */
      if (error instanceof SyntaxError) {
         return NextResponse.json(
            { message: 'INVALID_SETTINGS' },
            { status: 400 }
         )
      }
      if (error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_SETTINGS', issues: error.issues },
            { status: 400 }
         )
      }
      console.error('[ADMIN_SETTINGS_PUT]', error)
      return NextResponse.json(
         { message: 'SETTINGS_SAVE_FAILED' },
         { status: 500 }
      )
   }
}

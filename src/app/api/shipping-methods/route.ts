import prisma from '@/lib/prisma'
import { resolveShippingCarrierProvider } from '@/lib/providers/shipping-carrier'
import { canOfferCarrierRate, quoteShippingWithCarrier } from '@/lib/shipping'
import { NextResponse } from 'next/server'

/**
 * The adapter for one carrier row, or `null` when the row is not usable.
 *
 * Kept here rather than inline in the map so the `mode` and `settings` read
 * happens once per method instead of twice — the conditional spread below would
 * otherwise call it four times for one row.
 */
function carrierProviderFor(
   carrier: {
      code: 'Post' | 'Tipax' | 'Chapar'
      mode: 'Live' | 'Fake'
      settings: unknown
   } | null
) {
   if (!carrier) return null

   return resolveShippingCarrierProvider(carrier.code, carrier.mode, carrier.settings)
}

export async function GET(req: Request) {
   try {
      const city = new URL(req.url).searchParams.get('city')?.trim() ?? ''
      const methods = await prisma.shippingMethod.findMany({
         where: { isActive: true },
         orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
         include: {
            carrier: {
               select: {
                  id: true,
                  code: true,
                  title: true,
                  isActive: true,
                  mode: true,
                  settings: true,
               },
            },
         },
      })

      /* A carrier method is priced by its adapter, which may be asynchronous.
         `Promise.all` keeps the endpoint answering once rather than making the
         caller guess which methods are cheap. */
      const quotes = await Promise.all(
         methods.map((method) => {
            /* Bound to a local first: `method.carrier` appears in both the
               condition and the value, and narrowing does not survive into the
               object literal otherwise. */
            const row = method.carrier
            const provider = carrierProviderFor(row)
            const carrier =
               provider && row ? { code: row.code, provider } : null

            return quoteShippingWithCarrier({ ...method, carrier }, city, 0)
         })
      )

      const result = methods.map((method, index) => {
         const quote = quotes[index]
         /* Stated explicitly so the checkout can explain *why* a carrier method
            is disabled instead of silently omitting the option. */
         const carrierRateAvailable = canOfferCarrierRate({
            carrierIsActive: method.carrier?.isActive ?? false,
            carrierConfigured: Boolean(method.carrierId),
         })
         return {
            carrierRateAvailable,
            id: method.id,
            code: method.code,
            title: method.title,
            description: method.description,
            type: method.type,
            amount: method.amount,
            freeAbove: method.freeAbove,
            allowedCities: method.allowedCities,
            carrier: method.carrier
               ? {
                    id: method.carrier.id,
                    code: method.carrier.code,
                    title: method.carrier.title,
                    isActive: method.carrier.isActive,
                 }
               : null,
            available: quote.available,
            unavailableReason: quote.reason ?? null,
         }
      })

      return NextResponse.json(result, {
         headers: { 'Cache-Control': 'no-store' },
      })
   } catch (error) {
      console.error('[SHIPPING_METHODS_GET]', error)
      return NextResponse.json(
         { message: 'SHIPPING_METHODS_READ_FAILED' },
         { status: 500 }
      )
   }
}

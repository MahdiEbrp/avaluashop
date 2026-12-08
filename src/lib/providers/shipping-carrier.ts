/**
 * Carrier pricing, behind the provider seam.
 *
 * `shipping.ts` documented an honest gap: `shippingCarrierRegistry` was empty,
 * so a `CarrierCalculated` method could never produce a price and checkout would
 * show it as unavailable. The comment said an adapter had to exist first.
 *
 * This is that adapter — and, because no Iranian carrier offers a rates API this
 * codebase can call, the adapter that ships is a `Fake` one. That is not a
 * shortcut: a fake carrier is exactly what a checkout flow needs to exercise the
 * `CarrierCalculated` branch, and the `Live` adapter remains required before any
 * real carrier is enabled.
 */
import { roundToman } from '@/lib/money'
import { isFakeAllowed, type ProviderMode } from '@/lib/providers/mode'

export type CarrierCode = 'Post' | 'Tipax' | 'Chapar'

export interface CarrierQuoteInput {
   city: string
   /** Weight in grams; the sum of the cart's products. */
   weightGrams: number
   /** Discounted subtotal, in Toman. */
   subtotal: number
}

export interface CarrierQuote {
   amount: number
   /** Free-form estimate shown to the customer. */
   etaDays: number
}

export interface ShippingCarrierProvider {
   readonly name: 'live' | 'fake'
   quote(input: CarrierQuoteInput): Promise<CarrierQuote>
}

/**
 * The live adapter.
 *
 * It refuses rather than guessing: a carrier with no rates integration cannot be
 * priced, and inventing a number here would charge a customer for a service the
 * shop cannot buy. `CarrierQuoteUnavailableError` is what `quoteShipping` turns
 * into `CARRIER_QUOTE_UNAVAILABLE`, which the checkout already explains.
 */
export class CarrierQuoteUnavailableError extends Error {
   constructor(readonly carrier: CarrierCode) {
      super(`CARRIER_RATES_NOT_INTEGRATED:${carrier}`)
      this.name = 'CarrierQuoteUnavailableError'
   }
}

export class LiveShippingCarrierProvider implements ShippingCarrierProvider {
   readonly name = 'live' as const

   constructor(private readonly carrier: CarrierCode) {}

   quote(): Promise<CarrierQuote> {
      return Promise.reject(new CarrierQuoteUnavailableError(this.carrier))
   }
}

/**
 * The fake carrier's table.
 *
 * Deliberately simple and deterministic: a base fee plus a per-kilogram rate,
 * both from `settings` with defaults. A "realistic" random quote would make a
 * screenshot unrepeatable and a test flaky, which is the opposite of useful.
 */
export interface FakeCarrierSettings {
   baseToman: number
   perKgToman: number
   etaDays: number
}

export const FAKE_CARRIER_DEFAULTS: FakeCarrierSettings = {
   baseToman: 45_000,
   perKgToman: 12_000,
   etaDays: 3,
}

/** Read the fake carrier's price table out of a `settings` column. */
export function fakeCarrierSettings(settings: unknown): FakeCarrierSettings {
   const read = (key: keyof FakeCarrierSettings) => {
      if (!settings || typeof settings !== 'object' || Array.isArray(settings))
         return null
      const value = (settings as Record<string, unknown>)[key]

      return typeof value === 'number' && Number.isFinite(value) && value >= 0
         ? value
         : undefined
   }

   return {
      baseToman: read('baseToman') ?? FAKE_CARRIER_DEFAULTS.baseToman,
      perKgToman: read('perKgToman') ?? FAKE_CARRIER_DEFAULTS.perKgToman,
      etaDays: read('etaDays') ?? FAKE_CARRIER_DEFAULTS.etaDays,
   }
}

export class FakeShippingCarrierProvider implements ShippingCarrierProvider {
   readonly name = 'fake' as const

   constructor(private readonly table: FakeCarrierSettings) {}

   quote(input: CarrierQuoteInput): Promise<CarrierQuote> {
      /* Ceiling, not round: a 1.2 kg parcel is billed as 2 kg by every carrier
        that bills by the kilogram, and a fake that undercharges would hide a
        pricing bug rather than demonstrate the flow. */
      const kilograms = Math.max(1, Math.ceil(input.weightGrams / 1000))

      /* Not `async`: the price table is in the row, so there is nothing to
         await. The interface promises a Promise, so one is returned. */
      return Promise.resolve({
         amount: roundToman(
            this.table.baseToman + kilograms * this.table.perKgToman
         ),
         etaDays: this.table.etaDays,
      })
   }
}

/**
 * Pick the adapter for one carrier row.
 *
 * @param carrier the enum code, used only for the live adapter's error
 * @param mode the stored row's mode
 * @param settings the carrier's `settings` column (the fake's price table)
 */
export function resolveShippingCarrierProvider(
   carrier: CarrierCode,
   mode: ProviderMode,
   settings: unknown,
   nodeEnv: string | undefined = process.env.NODE_ENV
): ShippingCarrierProvider {
   isFakeAllowed(`shipping:${carrier}`, mode, nodeEnv)

   return mode === 'Fake'
      ? new FakeShippingCarrierProvider(fakeCarrierSettings(settings))
      : new LiveShippingCarrierProvider(carrier)
}

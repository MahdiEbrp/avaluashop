/**
 * Money in this shop is always an exact **integer number of Toman** (`IRT`).
 *
 * Two currencies are in play and confusing them is a real risk:
 *   - the storefront, the admin panel and every database column price in
 *     Toman, which is what Iranian shoppers read on a price tag;
 *   - Tabapay (like every Iranian PSP) expects **Rial**, ten times larger.
 *
 * Floating-point prices were the original source of that confusion: `0.1 + 0.2`
 * style drift reached the gateway as a rounded-but-wrong amount and stored
 * `120000.00000000001` in the database. Every monetary column is now `Int`, and
 * every conversion goes through this module so the ratio lives in one place.
 */

/** 1 Toman = 10 Rial. Iranian PSPs settle in Rial only. */
export const RIAL_PER_TOMAN = 10

/**
 * 1,000,000,000 Toman (10 billion Rial) — far above any realistic cart, but
 * small enough that a stray multiplication cannot silently lose precision
 * inside `Number.MAX_SAFE_INTEGER`.
 */
export const MAX_TOMAN = 1_000_000_000

/**
 * The pricing invariant every write path shares: a discount may not exceed the
 * price it is taken from, and neither may be negative.
 *
 * `POST /api/admin/products` used to accept a product whose `discount` was
 * larger than its `price` — the Zod schemas validated each field on its own
 * (`min(0)` for one, `positive()` for the other), and only the PATCH route
 * compared them. The storefront never showed the nonsense because
 * `effectivePriceAndDiscount` clamps on read, which is exactly why it went
 * unnoticed: the row was wrong, the shop looked fine, and the CHECK constraint
 * later rejected the deploy.
 *
 * Returning a code rather than a boolean keeps every caller's response body
 * identical without each one inventing its own message.
 */
export type PriceRuleViolation = 'DISCOUNT_EXCEEDS_PRICE' | 'NEGATIVE_AMOUNT'

/**
 * @returns the violation, or `null` when the pair is legal.
 */
export function findPriceRuleViolation(
   price: number,
   discount: number
): PriceRuleViolation | null {
   if (price < 0 || discount < 0) return 'NEGATIVE_AMOUNT'
   if (discount > price) return 'DISCOUNT_EXCEEDS_PRICE'
   return null
}

/** Thrown for values that can never be a valid price (NaN, fractions, negatives). */
export class InvalidTomanAmountError extends Error {
   constructor(readonly value: unknown) {
      super('INVALID_TOMAN_AMOUNT')
      this.name = 'InvalidTomanAmountError'
   }
}

/** A safe, non-negative integer within the supported Toman range. */
export function isTomanAmount(value: unknown): value is number {
   return (
      typeof value === 'number' &&
      Number.isSafeInteger(value) &&
      value >= 0 &&
      value <= MAX_TOMAN
   )
}

/**
 * Startup/invariant guard: refuse to persist a fractional or out-of-range price.
 * `Number.isSafeInteger` rejects both `NaN`/`Infinity` and `12.5`.
 */
export function assertToman(value: unknown): number {
   if (!isTomanAmount(value)) throw new InvalidTomanAmountError(value)

   return value
}

/**
 * Round to the nearest whole Toman and clamp at zero.
 *
 * Only used where an exact integer cannot exist before the operation — a
 * percentage discount or the tax rate. Prices read from the database are
 * already integers and must go through `assertToman` instead.
 */
export function roundToman(value: unknown): number {
   if (typeof value !== 'number' || !Number.isFinite(value)) return 0

   return Math.min(MAX_TOMAN, Math.max(0, Math.round(value)))
}

/** Toman → Rial for the payment gateway. Throws instead of sending a bad amount. */
export function tomanToRial(toman: number): number {
   const rial = assertToman(toman) * RIAL_PER_TOMAN
   /* Defence in depth: `assertToman` already caps the input at `MAX_TOMAN`, so
      the product cannot leave the safe-integer range today. A future change to
      either constant must not silently send a rounded amount to the gateway. */
   /* v8 ignore next */
   if (!Number.isSafeInteger(rial)) throw new InvalidTomanAmountError(toman)

   return rial
}


import type { PriceBreakdown } from '@/types/product'

/**
 * Price helpers shared by every price display on the storefront.
 *
 * Inputs are the raw database integers (Toman); outputs keep the integer
 * contract and derive the badge percentage. Invalid input is clamped, never
 * thrown — a price tag must not take the page down.
 */

/** Round to the nearest percent and clamp to 0–100. */
export function discountPercentOf(price: number, discount: number): number {
   if (!Number.isFinite(price) || !Number.isFinite(discount)) return 0
   if (price <= 0 || discount <= 0) return 0

   return Math.min(100, Math.max(0, Math.round((discount / price) * 100)))
}

/** Derive `{ finalPrice, discountPercent }` from raw integers. */
export function getPriceBreakdown(
   price: number,
   discount: number
): PriceBreakdown {
   const safePrice =
      Number.isFinite(price) && price > 0 ? Math.floor(price) : 0
   const safeDiscount =
      Number.isFinite(discount) && discount > 0
         ? Math.min(Math.floor(discount), safePrice)
         : 0

   return {
      price: safePrice,
      discount: safeDiscount,
      finalPrice: safePrice - safeDiscount,
      discountPercent: discountPercentOf(safePrice, safeDiscount),
   }
}

/**
 * Sell-through percentage for the Amazing Offers progress bar.
 * `sold / (sold + stock)`, rounded, 0 when both are zero (nothing to show).
 */
export function soldPercent(soldCount: number, stock: number): number {
   const sold = Number.isFinite(soldCount) && soldCount > 0 ? soldCount : 0
   const left = Number.isFinite(stock) && stock > 0 ? stock : 0
   const total = sold + left
   if (total === 0) return 0

   return Math.min(100, Math.max(0, Math.round((sold / total) * 100)))
}

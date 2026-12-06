import type { AmazingOffer } from '@/types/home'

/**
 * Build the «پیشنهاد شگفت‌انگیز» list.
 *
 * The rule that matters: price, discount and stock come from the SAME resolver
 * the product cards use (`toProductSummary` → `resolveEffectiveSale`), never
 * from the product's own columns. Reading `Product.price` here advertised the
 * base price of a product whose cheapest buyable variant cost something else —
 * two different numbers for one product on one page.
 *
 * A product with no buyable variant is dropped rather than shown at its base
 * price: a campaign tile is an invitation to buy, and there is nothing to buy.
 */

/** The product columns a campaign tile needs; everything else is resolved. */
export interface OfferSource {
   id: string
   title: string
   images: readonly (string | null)[]
   isFastDelivery: boolean
}

/** What the caller must supply: the sale view and the cart-context fields. */
export interface OfferCandidate<TProduct extends OfferSource> {
   product: TProduct
   /** Resolved price/discount/stock, as the product card shows them. */
   sale: {
      price: number
      discount: number
      stock: number
      isAvailable: boolean
   }
}

/**
 * @param candidates products paired with their resolved sale view
 * @param soldCounts units sold per product id
 * @param soldPercent `soldCount / (soldCount + stock)`, 0–100
 * @param limit how many tiles to keep
 */
export function buildAmazingOffers<TProduct extends OfferSource>(
   candidates: readonly OfferCandidate<TProduct>[],
   soldCounts: ReadonlyMap<string, number>,
   soldPercent: (sold: number, stock: number) => number,
   limit = 6
): AmazingOffer[] {
   return candidates
      .filter((row) => row.sale.isAvailable && row.sale.discount > 0)
      .map((row) => ({
         ...row,
         percent:
            row.sale.price > 0
               ? Math.min(
                    100,
                    Math.round((row.sale.discount / row.sale.price) * 100)
                 )
               : 0,
      }))
      .toSorted((a, b) => b.percent - a.percent)
      .slice(0, limit)
      .map(({ product, sale }) => {
         const sold = soldCounts.get(product.id) ?? 0
         return {
            id: product.id,
            title: product.title,
            image: product.images[0] ?? null,
            price: sale.price,
            discount: sale.discount,
            isFastDelivery: product.isFastDelivery,
            stock: sale.stock,
            soldCount: sold,
            soldPercent: soldPercent(sold, sale.stock),
         }
      })
}

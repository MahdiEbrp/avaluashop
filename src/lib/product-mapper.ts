import { resolveEffectiveSale } from '@/lib/variants'
import type { ProductWithIncludes } from '@/types/prisma'
import type { ProductSummary, RatingSummary } from '@/types/product'

/**
 * The minimal variant slice a product card needs for effective price/stock.
 * Spread into every public product query that feeds `toProductSummary`.
 */
export const VARIANT_CARD_INCLUDE = {
   variants: {
      select: { price: true, discount: true, stock: true, isAvailable: true },
   },
} as const

/**
 * Narrow a full Prisma product (with brand/categories) to the card view
 * model. Ratings arrive separately from the batched groupBy query.
 *
 * Price/stock are resolved through `resolveEffectiveSale`: variant products
 * show the cheapest variant's price and the summed available stock, so a card
 * never advertises a price or stock the shop cannot actually sell.
 */
export function toProductSummary(
   product: ProductWithIncludes,
   rating?: RatingSummary | null
): ProductSummary {
   const sale = resolveEffectiveSale(
      {
         price: product.price,
         discount: product.discount,
         stock: product.stock,
         isAvailable: product.isAvailable,
      },
      product.variants
   )
   return {
      id: product.id,
      title: product.title,
      description: product.description,
      brand: product.brand
         ? {
              id: product.brand.id,
              title: product.brand.title,
              logo: product.brand.logo,
           }
         : null,
      categories: product.categories.map((category) => ({
         id: category.id,
         title: category.title,
         description: category.description ?? null,
      })),
      price: sale.price,
      discount: sale.discount,
      isAvailable: sale.isAvailable,
      isFastDelivery: product.isFastDelivery,
      stock: sale.stock,
      images: product.images,
      rating: rating ?? undefined,
   }
}

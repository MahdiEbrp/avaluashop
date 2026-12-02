import type { ProductWithIncludes } from '@/types/prisma'
import type { ProductSummary, RatingSummary } from '@/types/product'

/**
 * Narrow a full Prisma product (with brand/categories) to the card view
 * model. Ratings arrive separately from the batched groupBy query.
 */
export function toProductSummary(
   product: ProductWithIncludes,
   rating?: RatingSummary | null
): ProductSummary {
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
      price: product.price,
      discount: product.discount,
      isAvailable: product.isAvailable,
      isFastDelivery: product.isFastDelivery,
      stock: product.stock,
      images: product.images,
      rating: rating ?? undefined,
   }
}

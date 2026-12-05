import { getPriceBreakdown } from '@/lib/price'
import { cn } from '@/lib/utils'
import type { ProductSummary } from '@/types/product'
import Image from 'next/image'
import Link from 'next/link'
import { DiscountBadge } from './discount-badge'
import { DeliveryTag } from './delivery-tag'
import { PriceTag } from './price-tag'
import { RatingStars } from './rating-stars'
import { WishlistHeart } from './wishlist-heart'

const faDigits = new Intl.NumberFormat('fa-IR')

/**
 * Digikala-style product card. The whole surface is a link to the PDP; the
 * wishlist heart is a nested client island and stops propagation so it never
 * triggers navigation.
 */
export function ProductCard({
   product,
   className,
   eager = false,
}: Readonly<{
   product: ProductSummary
   className?: string
   /** Above-the-fold images skip lazy loading. */
   eager?: boolean
}>) {
   const breakdown = getPriceBreakdown(product.price, product.discount)
   const image = product.images[0] ?? null
   const lowStock =
      product.isAvailable && product.stock > 0 && product.stock <= 5

   return (
      <div
         className={cn(
            'group relative flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card transition-shadow duration-200 hover:shadow-lift',
            className
         )}
      >
         <Link
            href={`/products/${product.id}`}
            className="relative block aspect-square overflow-hidden bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={product.title}
         >
            {image ? (
               <Image
                  src={image}
                  alt={product.title}
                  fill
                  sizes="(min-width: 1280px) 20vw, (min-width: 1024px) 25vw, (min-width: 768px) 33vw, (min-width: 640px) 25vw, 50vw"
                  className="object-contain p-2 transition-transform duration-300 group-hover:scale-105"
                  priority={eager}
               />
            ) : (
               <span className="flex h-full w-full items-center justify-center text-xs text-muted-foreground">
                  بدون تصویر
               </span>
            )}
            {breakdown.discountPercent > 0 ? (
               <DiscountBadge
                  percent={breakdown.discountPercent}
                  className="absolute start-2 top-2"
               />
            ) : null}
            <span className="absolute end-2 top-2">
               <WishlistHeart productId={product.id} />
            </span>
            {product.isFastDelivery ? (
               <DeliveryTag
                  isFastDelivery
                  className="absolute bottom-2 start-2"
               />
            ) : null}
         </Link>

         <div className="flex flex-1 flex-col gap-1 p-2 md:p-3">
            {product.brand?.title ? (
               <Link
                  href={`/products?brand=${encodeURIComponent(product.brand.title)}`}
                  className="w-fit text-2xs font-medium text-muted-foreground transition-colors hover:text-digikala"
               >
                  {product.brand.title}
               </Link>
            ) : null}
            <Link
               href={`/products/${product.id}`}
               className="line-clamp-2 min-h-10 text-xs font-medium leading-5 text-card-foreground transition-colors hover:text-digikala md:text-sm"
            >
               {product.title}
            </Link>

            {product.rating && product.rating.count > 0 ? (
               <RatingStars
                  average={product.rating.average}
                  count={product.rating.count}
                  size="sm"
               />
            ) : null}

            <div className="mt-auto pt-2">
               {product.isAvailable ? (
                  <PriceTag
                     price={breakdown.price}
                     discount={breakdown.discount}
                     size="sm"
                     className="items-end"
                  />
               ) : (
                  <span className="text-xs font-semibold text-muted-foreground">
                     ناموجود
                  </span>
               )}
               {lowStock ? (
                  <p className="mt-1 text-3xs font-semibold text-crimson">
                     فقط {faDigits.format(product.stock)} عدد باقی مانده
                  </p>
               ) : null}
            </div>
         </div>
      </div>
   )
}

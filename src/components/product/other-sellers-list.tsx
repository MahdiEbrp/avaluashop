import { cn } from '@/lib/utils'
import { getPriceBreakdown } from '@/lib/price'
import type { OtherSellerOffer } from '@/types/product'
import { DeliveryTag } from './delivery-tag'
import { PriceTag } from './price-tag'
import { RatingStars } from './rating-stars'

const faDigits = new Intl.NumberFormat('fa-IR', { useGrouping: false })

/**
 * «فروشندگان دیگر» — renders nothing when this store is the only seller
 * (the common case here) rather than an empty shell. When the marketplace
 * grows, the page passes real offers and rows appear automatically.
 */
export function OtherSellersList({
   offers,
   title,
   addLabel,
   onAddToCart,
   className,
}: Readonly<{
   offers: OtherSellerOffer[]
   title: string
   addLabel: string
   onAddToCart?: (offerId: string) => void
   className?: string
}>) {
   if (offers.length === 0) return null

   return (
      <section aria-label={title} className={cn('rounded-2xl border border-border bg-card p-4', className)}>
         <h2 className="mb-3 text-sm font-bold text-foreground">{title}</h2>
         <ul className="flex flex-col divide-y divide-border">
            {offers.map((offer) => {
               const breakdown = getPriceBreakdown(offer.finalPrice, 0)
               return (
                  <li
                     key={offer.id}
                     className="flex flex-wrap items-center gap-3 py-3"
                  >
                     <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-foreground">
                           {offer.seller.name}
                        </p>
                        <div className="mt-0.5 flex items-center gap-2">
                           {typeof offer.seller.rating === 'number' ? (
                              <RatingStars average={offer.seller.rating} size="sm" />
                           ) : null}
                           <DeliveryTag
                              isFastDelivery={offer.deliveryDays <= 1}
                              variant="row"
                              className="text-[10px]"
                           />
                        </div>
                     </div>
                     <div className="flex flex-col items-end gap-1">
                        <PriceTag price={breakdown.price} size="sm" />
                        <span className="text-[10px] text-muted-foreground">
                           ارسال {faDigits.format(offer.deliveryDays)}روزه
                        </span>
                     </div>
                     {onAddToCart ? (
                        <button
                           type="button"
                           onClick={() => {
                              onAddToCart(offer.id)
                           }}
                           className="inline-flex h-8 items-center rounded-lg border border-digikala px-3 text-xs font-semibold text-digikala transition hover:bg-digikala-soft"
                        >
                           {addLabel}
                        </button>
                     ) : null}
                  </li>
               )
            })}
         </ul>
      </section>
   )
}

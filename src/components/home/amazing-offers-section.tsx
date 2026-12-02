import type { CSSProperties } from 'react'
import { cn } from '@/lib/utils'
import type { AmazingOffer } from '@/types/home'
import { getPriceBreakdown } from '@/lib/price'
import { ZapIcon } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { Carousel } from '@/components/ui/carousel'
import { CountdownTimer } from '@/components/ui/countdown-timer'
import { DiscountBadge } from '@/components/product/discount-badge'
import { DeliveryTag } from '@/components/product/delivery-tag'

const faDigits = new Intl.NumberFormat('fa-IR')

/**
 * «پیشنهاد ویژه» — the crimson gradient rail. Countdown targets a real
 * instant (end of local day by default); the sell-through bars are computed
 * from settled orders, never invented.
 */
export function AmazingOffersSection({
   offers,
   endsAt,
   title,
   endsInLabel,
   seeAllHref,
   seeAllLabel,
   soldLabel,
   className,
}: Readonly<{
   offers: AmazingOffer[]
   endsAt: string
   title: string
   endsInLabel: string
   seeAllHref: string
   seeAllLabel: string
   soldLabel: string
   className?: string
}>) {
   if (offers.length === 0) return null

   return (
      <section
         id="amazing-offers"
         aria-label={title}
         className={cn(
            'overflow-hidden rounded-2xl bg-offer-gradient p-3 shadow-md md:rounded-3xl md:p-5',
            className
         )}
      >
         <div className="mb-3 flex flex-wrap items-center justify-between gap-3 px-1">
            <div className="flex items-center gap-3">
               <span
                  aria-hidden="true"
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-white"
               >
                  <ZapIcon className="h-6 w-6 fill-warning text-warning" />
               </span>
               <div>
                  <h2 className="text-base font-black text-white md:text-xl">
                     {title}
                  </h2>
                  <p className="text-3xs font-medium text-white/85">
                     {endsInLabel}
                  </p>
               </div>
               <CountdownTimer
                  endsAt={endsAt}
                  ariaLabel={endsInLabel}
                  className="ms-1 hidden sm:inline-flex"
               />
            </div>
            <Link
               href={seeAllHref}
               className="rounded-lg bg-white/15 px-3 py-2 text-2xs font-bold text-white transition hover:bg-white/25 md:text-xs"
            >
               {seeAllLabel}
            </Link>
         </div>
         <div className="sm:hidden">
            <CountdownTimer endsAt={endsAt} ariaLabel={endsInLabel} className="mb-2 ms-1" />
         </div>

         <Carousel
            ariaLabel={title}
            itemClassName="basis-5/12 sm:basis-1/4 lg:basis-1/5 xl:basis-1/6"
            previousLabel="قبلی"
            nextLabel="بعدی"
         >
            {offers.map((offer) => {
               const breakdown = getPriceBreakdown(offer.price, offer.discount)
               return (
                  <Link
                     key={offer.id}
                     href={`/products/${offer.id}`}
                     className="flex h-full flex-col gap-2 rounded-xl bg-white p-2 transition-transform hover:-translate-y-0.5"
                  >
                     <span className="relative block aspect-square overflow-hidden rounded-lg bg-secondary">
                        {offer.image ? (
                           <Image
                              src={offer.image}
                              alt={offer.title}
                              fill
                              sizes="180px"
                              className="object-contain p-1.5"
                           />
                        ) : (
                           <span className="flex h-full w-full items-center justify-center text-3xs text-muted-foreground">
                              بدون تصویر
                           </span>
                        )}
                        {breakdown.discountPercent > 0 ? (
                           <DiscountBadge
                              percent={breakdown.discountPercent}
                              className="absolute start-1 top-1"
                           />
                        ) : null}
                        {offer.isFastDelivery ? (
                           <DeliveryTag
                              isFastDelivery
                              className="absolute bottom-1 start-1 !bg-white/90"
                           />
                        ) : null}
                     </span>
                     <span className="line-clamp-2 min-h-8 text-3xs font-medium leading-4 text-foreground">
                        {offer.title}
                     </span>
                     <span className="mt-auto flex flex-col gap-1">
                        <span className="flex items-center justify-between gap-1">
                           <span className="text-xs font-extrabold tabular-nums text-foreground">
                              {faDigits.format(breakdown.finalPrice)}
                           </span>
                        </span>
                        <span className="flex items-center gap-1.5" dir="rtl">
                           <span
                              className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary"
                              role="progressbar"
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-valuenow={offer.soldPercent}
                              aria-label={soldLabel}
                           >
                              <span
                                 className="block h-full w-(--sold) rounded-full bg-digikala transition-all"
                                 style={{ '--sold': `${offer.soldPercent}%` } as CSSProperties}
                              />
                           </span>
                           <span className="whitespace-nowrap text-4xs tabular-nums text-muted-foreground">
                              {faDigits.format(offer.soldCount)} {soldLabel}
                           </span>
                        </span>
                     </span>
                  </Link>
               )
            })}
         </Carousel>
      </section>
   )
}

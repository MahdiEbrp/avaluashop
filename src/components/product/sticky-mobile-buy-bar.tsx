'use client'

import { Spinner } from '@/components/native/icons'
import { Button } from '@/components/ui/button'
import { QuantityStepper } from '@/components/ui/quantity-stepper'
import {
   type LocalCartProduct,
   type LocalCartVariant,
} from '@/lib/cart'
import { getPriceBreakdown } from '@/lib/price'
import { useAddToCart } from '@/hooks/use-add-to-cart'
import { CartContextProvider } from '@/state/Cart'
import { cn } from '@/lib/utils'
import { ShoppingBasketIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { DiscountBadge } from './discount-badge'
import { PriceTag } from './price-tag'

/**
 * The fixed bottom bar shown only on <lg screens with a live CTA. The mobile
 * bottom navigation hides itself on the PDP route, so nothing overlaps.
 */
export function StickyMobileBuyBar({
   product,
   className,
   variant = null,
}: Readonly<{
   product: LocalCartProduct & {
      isAvailable: boolean
      stock: number
   }
   className?: string
   /** Selected variant snapshot; null/omitted for variant-less products. */
   variant?: LocalCartVariant | null
}>) {
   return (
      <CartContextProvider>
         <StickyMobileBuyBarInner product={product} className={className} variant={variant} />
      </CartContextProvider>
   )
}

function StickyMobileBuyBarInner({
   product,
   className,
   variant,
}: Readonly<{
   product: LocalCartProduct & {
      isAvailable: boolean
      stock: number
   }
   className?: string
   variant?: LocalCartVariant | null
}>) {
   const t = useTranslations('cart')
   const { count, fetching, changeCount } = useAddToCart(product, variant)
   const breakdown = getPriceBreakdown(product.price, product.discount)

   /* CTA state machine, computed before render to keep the JSX flat */
   let cta: React.ReactNode
   if (product.isAvailable) {
      if (fetching) {
         cta = (
            <Button disabled className="h-11 min-w-32">
               <Spinner />
            </Button>
         )
      } else if (count === 0) {
         cta = (
            <Button
               className="h-11 min-w-32 gap-2"
               onClick={() => void changeCount(1)}
            >
               <ShoppingBasketIcon className="h-5 w-5" aria-hidden="true" />
               {t('addToCart')}
            </Button>
         )
      } else {
         cta = (
            <div className="flex items-center gap-2">
               <QuantityStepper
                  quantity={count}
                  onChange={(next) => {
                     void changeCount(next > count ? 1 : -1)
                  }}
                  max={Math.max(1, product.stock)}
                  decreaseLabel={t('decreaseQty')}
                  increaseLabel={t('increaseQty')}
               />
               <Link
                  href="/cart"
                  aria-label={t('summaryTitle')}
                  className="inline-flex h-10 w-12 items-center justify-center rounded-lg bg-digikala text-white transition hover:bg-crimson"
               >
                  <ShoppingBasketIcon className="h-5 w-5" aria-hidden="true" />
               </Link>
            </div>
         )
      }
   } else {
      cta = (
         <Button disabled className="h-11 min-w-32">
            ناموجود
         </Button>
      )
   }

   return (
      <div
         className={cn(
            'fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 px-4 pb-[calc(env(safe-area-inset-bottom)+0.5rem)] pt-2 backdrop-blur lg:hidden',
            className
         )}
      >
         <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
            <div className="flex min-w-0 flex-col">
               {breakdown.discountPercent > 0 ? (
                  <DiscountBadge
                     percent={breakdown.discountPercent}
                     className="mb-0.5 w-fit"
                  />
               ) : null}
               <PriceTag
                  price={breakdown.price}
                  discount={breakdown.discount}
                  size="md"
               />
            </div>
            {cta}
         </div>
      </div>
   )
}

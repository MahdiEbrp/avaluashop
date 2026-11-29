'use client'

import { Separator } from '@/components/native/separator'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card'
import { useAuthenticated } from '@/hooks/useAuthentication'
import { isVariableValid } from '@/lib/utils'
import { useCartContext } from '@/state/Cart'
import { useTranslations } from 'next-intl'
import Link from 'next/link'

interface ReceiptCartItem {
   count: number
   product: {
      price: number
      discount: number
   }
}

const toman = new Intl.NumberFormat('fa-IR')

export function Receipt() {
   const t = useTranslations('cart')
   const commonT = useTranslations('common')
   const { authenticated } = useAuthenticated()
   const { loading, cart } = useCartContext()
   const items: ReceiptCartItem[] = isVariableValid(cart?.items)
      ? (cart.items as ReceiptCartItem[])
      : []

   const formatPrice = (value: number) =>
      commonT('toman', { amount: toman.format(Math.round(value)) })

   const subtotal = items.reduce(
      (total, item) => total + item.count * item.product.price,
      0
   )
   const productDiscount = items.reduce(
      (total, item) => total + item.count * item.product.discount,
      0
   )
   const payableBeforeShippingAndTax = Math.max(0, subtotal - productDiscount)
   const hasItems = items.length > 0

   return (
      <Card variant={loading ? 'loading' : 'default'} dir="rtl">
         <CardHeader className="p-4 pb-0">
            <h2 className="font-bold tracking-tight">{t('summaryTitle')}</h2>
         </CardHeader>
         <CardContent className="p-4">
            <div className="space-y-3 text-sm">
               <div className="flex justify-between gap-3">
                  <p>{t('itemsSubtotal')}</p>
                  <span>{formatPrice(subtotal)}</span>
               </div>
               <div className="flex justify-between gap-3">
                  <p>{t('productsDiscount')}</p>
                  <span className="text-success">
                     {formatPrice(productDiscount)}
                  </span>
               </div>
            </div>
            <Separator className="my-4" />
            <div className="flex justify-between gap-3 text-sm font-bold">
               <p>{t('subtotalAfterDiscount')}</p>
               <span>{formatPrice(payableBeforeShippingAndTax)}</span>
            </div>
            <p className="mt-3 text-xs leading-6 text-muted-foreground">
               {t('checkoutNotice')}
            </p>
            {/* Checkout requires an account (order history, refunds and saved
                addresses all hang off it). Saying so here — and not only after
                the shopper commits to paying — avoids a dead end. */}
            {authenticated ? null : (
               <p
                  role="note"
                  className="mt-2 rounded-lg border border-border bg-muted/60 p-3 text-xs leading-6"
               >
                  {t('loginRequiredNotice')}
               </p>
            )}
         </CardContent>
         <Separator />
         <CardFooter className="p-4">
            <Link
               /* Return the shopper straight to checkout after signing in. */
               href={
                  authenticated
                     ? '/checkout'
                     : '/login?next=%2Fcheckout'
               }
               className="w-full"
            >
               <Button disabled={loading || !hasItems} className="w-full">
                  {authenticated
                     ? t('continueToShipping')
                     : t('loginToContinue')}
               </Button>
            </Link>
         </CardFooter>
      </Card>
   )
}

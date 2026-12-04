'use client'

import { Spinner } from '@/components/native/icons'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { useAuthenticated } from '@/hooks/useAuthentication'
import {
   type LocalCartItem,
   adjustLocalCartCount,
   findLocalCartIndexById,
   getCountInCart,
   getLocalCart,
} from '@/lib/cart'
import { lineUnitSale } from '@/lib/mini-cart'
import { useCartContext } from '@/state/Cart'
import { MinusIcon, PlusIcon, X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import Image from 'next/image'
import Link from 'next/link'
import { useState } from 'react'

const toman = new Intl.NumberFormat('fa-IR')

interface ItemProps {
   cartItem: LocalCartItem
}

export const Item = ({ cartItem }: Readonly<ItemProps>) => {
   const t = useTranslations('cart')
   const commonT = useTranslations('common')
   const carouselT = useTranslations('carousel')
   const { authenticated } = useAuthenticated()
   const { cart, dispatchCart } = useCartContext()
   const [fetchingCart, setFetchingCart] = useState(false)
   const { product, productId, variant, variantId } = cartItem

   const formatPrice = (value: number) =>
      commonT('toman', { amount: toman.format(value) })

   async function getProduct() {
      try {
         const response = await fetch('/api/product', {
            method: 'POST',
            body: JSON.stringify({ productId }),
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json' },
         })
         return await response.json()
      } catch (error) {
         console.error({ error })
      }
   }

   async function updateCart(delta: number) {
      try {
         setFetchingCart(true)
         const count = getCountInCart({
            cartItems: cart?.items,
            productId,
            variantId,
         })
         const nextCount = Math.max(0, count + delta)

         if (authenticated) {
            const response = await fetch('/api/cart', {
               method: 'POST',
               body: JSON.stringify({
                  productId,
                  count: nextCount,
                  variantId: variantId ?? null,
               }),
               cache: 'no-store',
               headers: { 'Content-Type': 'application/json' },
            })
            dispatchCart(await response.json())
         } else {
            const localCart = getLocalCart()
            if (delta > 0 && count > 0) {
               adjustLocalCartCount(localCart, productId, delta, variantId)
            } else if (delta > 0) {
               localCart.items.push({
                  productId,
                  variantId: variantId ?? null,
                  variant: variant ?? null,
                  product:
                     (await getProduct()) as ItemProps['cartItem']['product'],
                  count: 1,
               })
            } else if (count > 1) {
               adjustLocalCartCount(localCart, productId, delta, variantId)
            } else {
               const index = findLocalCartIndexById(
                  localCart,
                  productId,
                  variantId
               )
               if (index >= 0) localCart.items.splice(index, 1)
            }
            dispatchCart(localCart)
         }
      } catch (error) {
         console.error({ error })
      } finally {
         setFetchingCart(false)
      }
   }

   const count = getCountInCart({
      cartItems: cart?.items,
      productId,
      variantId,
   })
   /* Rendered placeholders: a cart line whose product was deleted still has to
      draw, so every read falls back instead of asserting. Variant overrides
      inherit the product values when null, same as the DB semantics. */
   const { price: unitPrice, discount: unitDiscount } = lineUnitSale(cartItem)
   const price = unitPrice - unitDiscount
   const image = variant?.image || product?.images[0] || ''
   const isDiscounted = unitDiscount > 0
   /* «کفش — مشکی» style label; a deleted-product placeholder line still
      renders (empty title) instead of crashing. */
   const title =
      product?.title && variant?.title
         ? `${product.title} — ${variant.title}`
         : (product?.title ?? variant?.title ?? '')

   function renderControls() {
      if (fetchingCart) {
         return (
            <Button disabled>
               <Spinner />
            </Button>
         )
      }
      if (count === 0) {
         return (
            <Button onClick={() => void updateCart(1)}>{t('addToCart')}</Button>
         )
      }
      return (
         <div className="flex items-center gap-2">
            <Button
               variant="outline"
               size="icon"
               aria-label={t('decreaseQty')}
               onClick={() => void updateCart(-1)}
            >
               {count === 1 ? (
                  <X className="h-4" />
               ) : (
                  <MinusIcon className="h-4" />
               )}
            </Button>
            <Button disabled variant="ghost" size="icon">
               {count}
            </Button>
            <Button
               variant="outline"
               size="icon"
               aria-label={t('increaseQty')}
               onClick={() => void updateCart(1)}
            >
               <PlusIcon className="h-4" />
            </Button>
         </div>
      )
   }

   return (
      <Card dir="rtl">
         <CardHeader className="p-0 md:hidden">
            <div className="relative h-32 w-full">
               <Link href={`/products/${String(product?.id)}`}>
                  <Image
                     className="rounded-t-lg object-cover"
                     src={image}
                     alt={title || carouselT('defaultAlt')}
                     fill
                     sizes="50vw"
                  />
               </Link>
            </div>
         </CardHeader>
         <CardContent className="grid grid-cols-6 gap-4 p-3">
            <div className="relative col-span-2 hidden w-full md:inline-flex">
               <Link href={`/products/${String(product?.id)}`}>
                  <Image
                     className="rounded-lg object-cover"
                     src={image}
                     alt={title || carouselT('defaultAlt')}
                     fill
                  />
               </Link>
            </div>
            <div className="col-span-4 block space-y-3 text-right">
               <Link href={`/products/${String(product?.id)}`}>
                  <h2 className="font-semibold">{title}</h2>
               </Link>
               {product?.description ? (
                  <p className="text-xs leading-6 text-muted-foreground">
                     {product.description}
                  </p>
               ) : null}
               <div className="flex items-center gap-2">
                  {isDiscounted ? (
                     <>
                        <Badge variant="destructive">
                           <span className="line-through">
                              {formatPrice(unitPrice)}
                           </span>
                        </Badge>
                        <strong>{formatPrice(price)}</strong>
                     </>
                  ) : (
                     <strong>{formatPrice(unitPrice)}</strong>
                  )}
               </div>
               {renderControls()}
            </div>
         </CardContent>
      </Card>
   )
}
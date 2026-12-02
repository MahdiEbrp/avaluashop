'use client'

import {
   type LocalCartProduct,
   adjustLocalCartCount,
   findLocalCartIndexById,
   getCountInCart,
   getLocalCart,
} from '@/lib/cart'
import { useAuthenticated } from '@/hooks/useAuthentication'
import { useCartContext } from '@/state/Cart'
import { useState } from 'react'

/**
 * Shared guest/member add-to-cart mutation used by the PDP buy box and the
 * sticky mobile bar. Must be used under `<CartContextProvider>`.
 */
export function useAddToCart(
   product: LocalCartProduct & { isAvailable: boolean; stock?: number }
) {
   const { authenticated } = useAuthenticated()
   const { cart, dispatchCart } = useCartContext()
   const [fetching, setFetching] = useState(false)

   async function changeCount(delta: 1 | -1) {
      try {
         setFetching(true)
         const count = getCountInCart({
            cartItems: cart?.items,
            productId: product.id,
         })
         const nextCount = Math.max(0, count + delta)

         if (authenticated) {
            const response = await fetch('/api/cart', {
               method: 'POST',
               body: JSON.stringify({
                  productId: product.id,
                  count: nextCount,
               }),
               cache: 'no-store',
               headers: { 'Content-Type': 'application/json' },
            })
            dispatchCart(await response.json())
            return
         }

         const localCart = getLocalCart()
         if (delta > 0) {
            if (count > 0) {
               adjustLocalCartCount(localCart, product.id, 1)
            } else {
               localCart.items.push({
                  productId: product.id,
                  product: {
                     id: product.id,
                     title: product.title,
                     description: product.description,
                     price: product.price,
                     discount: product.discount,
                     images: product.images,
                  },
                  count: 1,
               })
            }
         } else {
            const index = findLocalCartIndexById(localCart, product.id)
            if (count > 1) {
               adjustLocalCartCount(localCart, product.id, -1)
            } else if (index >= 0) {
               localCart.items.splice(index, 1)
            }
         }
         dispatchCart(localCart)
      } catch (error) {
         console.error({ error })
      } finally {
         setFetching(false)
      }
   }

   const count = getCountInCart({
      cartItems: cart?.items,
      productId: product.id,
   })

   return { count, fetching, changeCount }
}

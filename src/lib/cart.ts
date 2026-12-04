/* The product snapshot a guest line carries so the cart can render offline. */
export interface LocalCartProduct {
   id: string
   title: string
   description?: string | null
   price: number
   discount: number
   images: string[]
}

/**
 * The variant snapshot a guest line carries. `price`/`discount` are null when
 * the variant inherits the product-level value, exactly like the DB columns.
 */
export interface LocalCartVariant {
   id: string
   title: string | null
   price: number | null
   discount: number | null
   image: string | null
}

export interface LocalCartItem {
   productId: string
   variantId?: string | null
   variant?: LocalCartVariant | null
   product?: LocalCartProduct
   count: number
}

export interface LocalCart {
   items: LocalCartItem[]
}

export function writeLocalCart(items: LocalCart) {
   globalThis.localStorage.setItem('Cart', JSON.stringify(items))
}

export function getLocalCart(): LocalCart {
   /* v8 ignore next -- only Node (no `localStorage`) takes the else branch */
   if ('localStorage' in globalThis) {
      try {
         const stored = globalThis.localStorage.getItem('Cart')
         return stored === null
            ? { items: [] }
            : (JSON.parse(stored) as LocalCart)
      } catch {
         writeLocalCart({ items: [] })
         return { items: [] }
      }
   }

   /* v8 ignore next -- a browser always has localStorage; Node does not run this */
   return { items: [] }
}

/** Matches a line by product, optionally by variant (null = variant-less). */
function lineMatches(
   item: { productId: string; variantId?: string | null },
   productId: string,
   variantId?: string | null
): boolean {
   if (item.productId !== productId) return false
   if (variantId === undefined) return true
   return (item.variantId ?? null) === (variantId ?? null)
}

export function getCountInCart({
   cartItems,
   productId,
   variantId,
}: {
   cartItems?: readonly LocalCartItem[] | null
   productId?: string
   variantId?: string | null
}): number {
   for (const cartItem of cartItems ?? []) {
      if (
         cartItem &&
         productId &&
         lineMatches(cartItem, productId, variantId)
      ) {
         return cartItem.count
      }
   }

   return 0
}

export function findLocalCartIndexById(
   cart: LocalCart,
   productId?: string,
   variantId?: string | null
): number {
   return cart.items.findIndex((item) =>
      productId ? lineMatches(item, productId, variantId) : false
   )
}

/**
 * Adds `delta` to every line of the guest cart that matches `productId` (and
 * `variantId` when given — without it, ALL variants of the product move,
 * which is what the old productId-only callers expect).
 */
export function adjustLocalCartCount(
   cart: LocalCart,
   productId: string | undefined,
   delta: number,
   variantId?: string | null
): LocalCart {
   for (const item of cart.items) {
      if (
         productId &&
         (variantId === undefined ||
            (item.variantId ?? null) === (variantId ?? null)) &&
         item.productId === productId
      ) {
         item.count += delta
      }
   }

   return cart
}
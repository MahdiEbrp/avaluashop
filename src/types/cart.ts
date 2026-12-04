/**
 * Cart view models shared by the mini cart, the cart badge and totals math.
 * The guest cart persists these shapes in localStorage; the server cart is
 * mapped onto them in `state/Cart`.
 */

/** One line in the cart as the header/mini-cart render it. */
export interface MiniCartLine {
   productId: string
   /** Set for variant lines (e.g. «مشکی / ۲۵۶GB»); null otherwise. */
   variantId: string | null
   title: string
   image: string | null
   /** Integer Toman, shelf price before discount. */
   unitPrice: number
   /** Integer Toman, absolute discount per unit. */
   unitDiscount: number
   quantity: number
   /** Integer Toman, line total after discount. */
   lineTotal: number
   isAvailable: boolean
}

/** Header badge + mini-cart payload. */
export interface MiniCartData {
   lines: MiniCartLine[]
   /** Total quantity across lines (what the badge shows). */
   itemsCount: number
   /** Integer Toman, sum of line totals. */
   subtotal: number
   /** Integer Toman, total discount saved. */
   discountTotal: number
   /** Where the CTA leads (`/cart`). */
   cartHref: string
   checkoutHref?: string
}

/** The full cart summary rendered on the cart page. */
export interface CartTotals {
   itemsCount: number
   /** Sum of `unitPrice * quantity`, integer Toman. */
   grossTotal: number
   /** Sum of `unitDiscount * quantity`, integer Toman. */
   discountTotal: number
   /** `grossTotal - discountTotal`, integer Toman. */
   payableTotal: number
}

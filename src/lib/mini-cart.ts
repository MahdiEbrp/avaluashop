import type { LocalCartItem } from '@/lib/cart'
import type { MiniCartData, MiniCartLine, CartTotals } from '@/types/cart'

/**
 * Pure cart math shared by the header badge, the mini cart and the cart page.
 * Lines without a product snapshot (server cart still syncing) are skipped —
 * never rendered as ₹0 placeholders.
 */

export function buildMiniCart(
   items: readonly LocalCartItem[],
   cartHref = '/cart'
): MiniCartData {
   const lines: MiniCartLine[] = []
   let itemsCount = 0
   let subtotal = 0
   let discountTotal = 0

   for (const item of items) {
      const product = item.product
      const quantity =
         Number.isFinite(item.count) && item.count > 0
            ? Math.floor(item.count)
            : 0
      if (!product || quantity === 0) continue

      const unitPrice = Math.max(0, Math.floor(product.price || 0))
      const unitDiscount = Math.min(
         unitPrice,
         Math.max(0, Math.floor(product.discount || 0))
      )
      const lineTotal = (unitPrice - unitDiscount) * quantity

      itemsCount += quantity
      subtotal += lineTotal
      discountTotal += unitDiscount * quantity

      lines.push({
         productId: item.productId,
         title: product.title,
         image: product.images?.[0] ?? null,
         unitPrice,
         unitDiscount,
         quantity,
         lineTotal,
         isAvailable: true,
      })
   }

   return {
      lines,
      itemsCount,
      subtotal,
      discountTotal,
      cartHref,
      checkoutHref: undefined,
   }
}

export function buildCartTotals(
   items: readonly LocalCartItem[]
): CartTotals {
   let itemsCount = 0
   let grossTotal = 0
   let discountTotal = 0

   for (const item of items) {
      const product = item.product
      const quantity =
         Number.isFinite(item.count) && item.count > 0
            ? Math.floor(item.count)
            : 0
      if (!product || quantity === 0) continue

      const unitPrice = Math.max(0, Math.floor(product.price || 0))
      const unitDiscount = Math.min(
         unitPrice,
         Math.max(0, Math.floor(product.discount || 0))
      )
      itemsCount += quantity
      grossTotal += unitPrice * quantity
      discountTotal += unitDiscount * quantity
   }

   return {
      itemsCount,
      grossTotal,
      discountTotal,
      payableTotal: grossTotal - discountTotal,
   }
}

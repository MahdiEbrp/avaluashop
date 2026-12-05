/**
 * What may happen to a product that other rows point at.
 *
 * "Delete" was one question with four different answers mixed together. The
 * route counted every reference — orders, cart lines, reviews, wishlists — and
 * archived if any existed. That made a shopper's cart, which is a *wish to buy*
 * and not a record of anything that happened, able to pin a product on the
 * store forever: an item abandoned in one cart was enough to turn a delete into
 * an archive nobody asked for.
 *
 * The distinction that matters is **history versus intent**:
 *
 * - `OrderItem` and `ProductReview` are records of something that happened.
 *   Deleting the product would destroy or orphan them — an order line is the
 *   only place a sale's price snapshot exists, and a review belongs to a user
 *   who wrote it against a product that would no longer be there.
 * - `CartItem` and the wishlist are statements of intent. When the product is
 *   gone they are meaningless, and keeping them alive is what makes the
 *   product undeletable in the first place.
 *
 * So a product referenced by history is **archived** — it stays in the store as
 * `ARCHIVED` with zero stock, the operator's intent ("take this off the store")
 * is served, and the history survives. A product referenced only by intent is
 * **deleted**, and the intent rows go with it.
 */

/** Which references count as history, and therefore as a reason to archive. */
export interface ProductReferences {
   orders: number
   reviews: number
}

/** Intent rows, deleted along with the product and never a reason to archive. */
export interface ProductIntentReferences {
   cartItems: number
   wishlists: number
}

export const PRODUCT_HISTORY_REFERENCES = ['orders', 'reviews'] as const

/**
 * Whether the product must be archived rather than deleted.
 *
 * Takes only the historical counts on purpose: the signature makes it
 * impossible to pass a cart count here and quietly reintroduce the bug this
 * module exists to end.
 */
export function mustArchiveProduct(references: ProductReferences): boolean {
   return references.orders > 0 || references.reviews > 0
}

/**
 * Why the product is being archived, for the audit entry.
 *
 * Named references rather than a boolean: an operator reading the trail later
 * should see "it had 3 order lines", not "it had references".
 */
export function archiveReason(references: ProductReferences): {
   reason: 'REFERENCED_BY_HISTORY'
   references: ProductReferences
} {
   return { reason: 'REFERENCED_BY_HISTORY', references }
}

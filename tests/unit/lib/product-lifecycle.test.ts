import {
   PRODUCT_HISTORY_REFERENCES,
   archiveReason,
   mustArchiveProduct,
} from '@/lib/product-lifecycle'

/**
 * The delete policy is one predicate, and its value is what it *refuses* to
 * accept: `mustArchiveProduct` takes only historical counts, so a future caller
 * cannot pass a cart count and reintroduce the bug where an abandoned cart made
 * a product undeletable.
 */
describe('mustArchiveProduct', () => {
   it('archives when orders exist', () => {
      expect(mustArchiveProduct({ orders: 1, reviews: 0 })).toBe(true)
   })

   it('archives when reviews exist', () => {
      expect(mustArchiveProduct({ orders: 0, reviews: 1 })).toBe(true)
   })

   it('allows a delete when neither kind of history points at the product', () => {
      /* Cart lines and wishlists are intent; they are not part of this
         signature at all, which is the guarantee. */
      expect(mustArchiveProduct({ orders: 0, reviews: 0 })).toBe(false)
   })

   it('archives on a large historical count without arithmetic surprises', () => {
      expect(mustArchiveProduct({ orders: 50_000, reviews: 0 })).toBe(true)
   })
})

describe('archiveReason', () => {
   it('names the reason and carries both counts for the trail', () => {
      expect(archiveReason({ orders: 3, reviews: 1 })).toEqual({
         reason: 'REFERENCED_BY_HISTORY',
         references: { orders: 3, reviews: 1 },
      })
   })

   it('reports zeros rather than omitting the key', () => {
      /* An auditor should be able to tell "no reviews" from "reviews not
         recorded" without reading the code. */
      expect(archiveReason({ orders: 0, reviews: 0 })).toEqual({
         reason: 'REFERENCED_BY_HISTORY',
         references: { orders: 0, reviews: 0 },
      })
   })
})

describe('PRODUCT_HISTORY_REFERENCES', () => {
   it('lists exactly the two kinds of reference that block a delete', () => {
      expect([...PRODUCT_HISTORY_REFERENCES]).toEqual(['orders', 'reviews'])
   })
})

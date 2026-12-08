/**
 * The products list's URL contract: the segment tabs and the low-stock range.
 *
 * Both had a defect that only shows up when you use the screen, not when you
 * render it once: a tab dropped every other filter, and «کم‌موجود» counted
 * sold-out products as low on stock so it overlapped «ناموجود».
 */
import { LOW_STOCK_THRESHOLD } from '@/app/admin/(dashboard)/products/components/constants'
import {
   buildProductTabHref,
   buildProductWhere,
} from '@/lib/admin/product-filters'

describe('buildProductTabHref', () => {
   it('keeps the search, category, brand and page size', () => {
      /* The whole point: a tab narrows *within* what you were already looking at.
         The hardcoded hrefs silently reset all four. */
      const href = buildProductTabHref(
         {
            q: 'کفش',
            category: 'c1',
            brand: 'b1',
            per: '50',
         },
         { availability: 'available' }
      )

      const query = new URL(href, 'http://localhost').searchParams

      expect(query.get('q')).toBe('کفش')
      expect(query.get('category')).toBe('c1')
      expect(query.get('brand')).toBe('b1')
      expect(query.get('per')).toBe('50')
      expect(query.get('availability')).toBe('available')
   })

   it('clears the previous tab filter rather than stacking two', () => {
      /* Going from «کم‌موجود» to «فعال» used to leave `stock=low` in the URL if
         the href had merely appended, producing a combination that is empty by
         construction and reads as «no products». */
      const href = buildProductTabHref({ stock: 'low', q: 'کفش' }, {
         availability: 'available',
      })
      const query = new URL(href, 'http://localhost').searchParams

      expect(query.get('stock')).toBeNull()
      expect(query.get('availability')).toBe('available')
   })

   it('drops the page number', () => {
      /* Page 4 of a narrower result set may not exist; landing on it shows an
         empty table for a filter that has rows. */
      const href = buildProductTabHref({ page: '4', q: 'کفش' }, { stock: 'out' })

      expect(new URL(href, 'http://localhost').searchParams.get('page')).toBeNull()
   })

   it('returns the bare path when nothing is selected', () => {
      expect(buildProductTabHref({}, {})).toBe('/admin/products')
   })

   it('ignores an empty filter value rather than writing `key=`', () => {
      /* A caller can pass the key with no value to mean "this tab clears it",
         and `URLSearchParams` would otherwise emit `?stock=`. */
      expect(buildProductTabHref({ q: 'کفش' }, { stock: '' })).toBe(
         '/admin/products?q=%DA%A9%D9%81%D8%B4'
      )
   })
})

describe('buildProductWhere — stock filters', () => {
   it('excludes sold-out products from «کم‌موجود»', () => {
      /* `lte: threshold` included zero, so a product with none left answered
         both tabs and the two counts disagreed with their own rows. */
      const where = buildProductWhere({ stock: 'low' })

      expect(where.stock).toEqual({ gte: 1, lte: LOW_STOCK_THRESHOLD })
   })

   it('keeps «ناموجود» at exactly zero', () => {
      expect(buildProductWhere({ stock: 'out' }).stock).toEqual({ equals: 0 })
   })

   it('does not filter on stock when no stock tab is active', () => {
      expect(buildProductWhere({}).stock).toBeUndefined()
   })
})

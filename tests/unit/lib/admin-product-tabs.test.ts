/**
 * The products list's URL contract: the segment tabs and the low-stock range.
 *
 * Both had a defect that only shows up when you use the screen, not when you
 * render it once: a tab dropped every other filter, and «کم‌موجود» counted
 * sold-out products as low on stock so it overlapped «ناموجود».
 */
import { LOW_STOCK_THRESHOLD } from '@/app/admin/(dashboard)/products/components/constants'
import {
   activeProductTab,
   buildProductOrderBy,
   buildProductSortHref,
   buildProductTabHref,
   buildProductPageHrefTemplate,
   buildProductSizeHrefTemplate,
   buildProductWhere,
   hasProductFilters,
   parseProductPage,
   parseProductPageSize,
   parseProductSort,
   PRODUCT_PAGE_SIZES,
   DEFAULT_PRODUCT_PAGE_SIZE,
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

describe('product sort contract', () => {
   it('falls back to newest-first when the URL asks for nothing', () => {
      expect(parseProductSort({})).toBeNull()
      expect(buildProductOrderBy({})).toEqual({ createdAt: 'desc' })
   })

   it('refuses a column the table does not show', () => {
      /* `orderBy` goes straight to Prisma, so `?sort=` must be a whitelist and
         not a passthrough. A key like `cost` would sort by a column the admin
         never displays. */
      expect(parseProductSort({ sort: 'cost' })).toBeNull()
      expect(buildProductOrderBy({ sort: 'cost', dir: 'asc' })).toEqual({
         createdAt: 'desc',
      })
   })

   it('reads the direction, and uses the column default when it is absent', () => {
      expect(parseProductSort({ sort: 'priceValue', dir: 'asc' })).toEqual({
         key: 'priceValue',
         dir: 'asc',
      })
      /* Price defaults to «most expensive first»; stock to «fewest first». */
      expect(buildProductOrderBy({ sort: 'priceValue' })).toEqual({
         price: 'desc',
      })
      expect(buildProductOrderBy({ sort: 'stock' })).toEqual({ stock: 'asc' })
   })

   it('sorts by sales through the relation, not a fake column', () => {
      expect(buildProductOrderBy({ sort: 'sales', dir: 'desc' })).toEqual({
         orders: { _count: 'desc' },
      })
   })

   it('ignores a garbage direction instead of dropping the sort', () => {
      expect(parseProductSort({ sort: 'stock', dir: 'sideways' })).toEqual({
         key: 'stock',
         dir: 'asc',
      })
   })
})

describe('buildProductSortHref', () => {
   it('applies the column default on the first click', () => {
      expect(buildProductSortHref({}, 'priceValue')).toBe(
         '/admin/products?sort=priceValue&dir=desc'
      )
   })

   it('flips direction when the same column is clicked again', () => {
      const once = buildProductSortHref(
         { sort: 'priceValue', dir: 'desc' },
         'priceValue'
      )
      expect(once).toBe('/admin/products?sort=priceValue&dir=asc')
      expect(
         buildProductSortHref({ sort: 'priceValue', dir: 'asc' }, 'priceValue')
      ).toBe('/admin/products?sort=priceValue&dir=desc')
   })

   it('starts from the default when a different column is clicked', () => {
      expect(
         buildProductSortHref({ sort: 'priceValue', dir: 'asc' }, 'stock')
      ).toBe('/admin/products?sort=stock&dir=asc')
   })

   it('keeps the filters and drops the page', () => {
      /* Row 1 of a new order is a different product, so page 4 would land in
         the middle of the list. The filters, unlike the page, must survive. */
      const href = buildProductSortHref(
         { q: 'کفش', brand: 'b1', page: '4', sort: 'stock', dir: 'asc' },
         'priceValue'
      )
      expect(href).toBe('/admin/products?q=%DA%A9%D9%81%D8%B4&brand=b1&sort=priceValue&dir=desc')
   })
})

describe('sorting is not filtering', () => {
   it('does not call the list «filtered» just because it is sorted', () => {
      /* `hasProductFilters` drives the empty state: with a sort counted as a
         filter, an empty store would show «چیزی پیدا نشد» and offer to clear a
         search the user never made. */
      expect(hasProductFilters({ sort: 'priceValue', dir: 'desc' })).toBe(false)
      expect(hasProductFilters({ q: 'کفش' })).toBe(true)
   })

   it('keeps the sort when a tab is clicked', () => {
      const href = buildProductTabHref(
         { q: 'کفش', sort: 'stock', dir: 'asc' },
         { stock: 'low' }
      )
      expect(href).toBe('/admin/products?q=%DA%A9%D9%81%D8%B4&sort=stock&dir=asc&stock=low')
   })
})

describe('buildProductWhere — text and facet filters', () => {
   it('searches the title case-insensitively and the id exactly', () => {
      /* Both in one OR: an admin pastes a cuid as often as they type a name,
         and a `contains` on the id would match unrelated rows. */
      expect(buildProductWhere({ q: '  کفش  ' })).toEqual({
         OR: [
            { title: { contains: 'کفش', mode: 'insensitive' } },
            { id: { equals: 'کفش' } },
         ],
      })
   })

   it('ignores a search that is only whitespace', () => {
      expect(buildProductWhere({ q: ' '.repeat(3) })).toEqual({})
   })

   it('maps each facet to its own clause', () => {
      expect(buildProductWhere({ category: 'c1' }).categories).toEqual({
         some: { id: 'c1' },
      })
      expect(buildProductWhere({ brand: 'b1' }).brandId).toBe('b1')
      expect(buildProductWhere({ availability: 'available' }).isAvailable).toBe(
         true
      )
      expect(
         buildProductWhere({ availability: 'unavailable' }).isAvailable
      ).toBe(false)
      expect(buildProductWhere({ discount: '1' }).discount).toEqual({ gt: 0 })
   })

   it('ignores a facet value it does not recognise', () => {
      /* The URL is user-editable. `availability=whatever` must narrow nothing
         rather than produce a clause Prisma would reject. */
      expect(buildProductWhere({ availability: 'whatever' })).toEqual({})
      expect(buildProductWhere({ discount: '0' })).toEqual({})
   })
})

describe('paging from the URL', () => {
   it('falls back to page 1 for anything unparseable', () => {
      expect(parseProductPage('3')).toBe(3)
      // eslint-disable-next-line unicorn/no-useless-undefined -- the missing param is the case under test
      expect(parseProductPage(undefined)).toBe(1)
      expect(parseProductPage('0')).toBe(1)
      expect(parseProductPage('-2')).toBe(1)
      expect(parseProductPage('abc')).toBe(1)
   })

   it('only honours the three sizes the bar offers', () => {
      /* `?per=1` would let a URL hammer the database with one-row queries. */
      for (const size of PRODUCT_PAGE_SIZES) {
         expect(parseProductPageSize(String(size))).toBe(size)
      }
      expect(parseProductPageSize('1')).toBe(DEFAULT_PRODUCT_PAGE_SIZE)
      expect(parseProductPageSize('9999')).toBe(DEFAULT_PRODUCT_PAGE_SIZE)
      // eslint-disable-next-line unicorn/no-useless-undefined -- a URL with no `per`, not an empty string
      expect(parseProductPageSize(undefined)).toBe(DEFAULT_PRODUCT_PAGE_SIZE)
   })

   it('pins the page to 1 when the size changes', () => {
      /* Staying on page 3 after a resize can land on a page that no longer
         exists. */
      const href = buildProductSizeHrefTemplate({
         q: 'کفش',
         page: '3',
         per: '25',
      })
      /* The placeholder is percent-encoded by `URLSearchParams` — `{size}`
         reaches the pager as `%7Bsize%7D` and is substituted there. Asserting
         the raw braces would pass only if the builder stopped using
         `URLSearchParams`, which is what keeps the Persian query safe. */
      expect(href).toContain('per=%7Bsize%7D')
      expect(href).toContain('page=1')
      expect(href).toContain('q=')
   })

   it('keeps the page size when paging, and drops empty values', () => {
      const href = buildProductPageHrefTemplate({
         q: 'کفش',
         per: '50',
         brand: '',
         page: '2',
      })
      expect(href).toContain('per=50')
      expect(href).toContain('page=%7Bpage%7D')
      expect(href).not.toContain('brand=')
   })
})

describe('activeProductTab', () => {
   it('derives the tab from the same params the query reads', () => {
      /* The tab and the table have to agree; deriving one from a separate
         state is how a «کم‌موجود» tab ends up above a list of everything. */
      expect(activeProductTab({ stock: 'out' })).toBe('out')
      expect(activeProductTab({ stock: 'low' })).toBe('low')
      expect(activeProductTab({ discount: '1' })).toBe('discounted')
      expect(activeProductTab({ availability: 'available' })).toBe('active')
      expect(activeProductTab({})).toBe('all')
      /* Precedence is explicit: a URL carrying two filter keys resolves to the
         first one below, not to whichever the object happened to list first. */
      expect(activeProductTab({ stock: 'out', discount: '1' })).toBe('out')
   })
})

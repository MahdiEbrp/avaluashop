import {
   BRANDS_PAGE_SIZE,
   buildBrandWhere,
   buildBrandsPageUrl,
   getBrandOrderBy,
   hasActiveBrandFilters,
   parseBrandsQuery,
} from '@/lib/admin/brands'

describe('parseBrandsQuery', () => {
   it('defaults to no filters, the title sort and page 1', () => {
      expect(parseBrandsQuery({})).toEqual({
         q: undefined,
         hasProducts: undefined,
         sort: 'title',
         page: 1,
      })
   })

   it('trims, caps and collapses blank queries', () => {
      expect(parseBrandsQuery({ q: '  نایک  ' }).q).toBe('نایک')
      expect(parseBrandsQuery({ q: ' '.repeat(3) }).q).toBeUndefined()
      expect(parseBrandsQuery({ q: 'a'.repeat(150) }).q).toHaveLength(100)
   })

   it('maps the products param to a boolean', () => {
      expect(parseBrandsQuery({ products: 'with' }).hasProducts).toBe(true)
      expect(parseBrandsQuery({ products: 'without' }).hasProducts).toBe(false)
      expect(parseBrandsQuery({ products: 'banana' }).hasProducts).toBeUndefined()
   })

   it('only honours known sort values', () => {
      expect(parseBrandsQuery({ sort: 'title' }).sort).toBe('title')
      expect(parseBrandsQuery({ sort: 'products' }).sort).toBe('products')
      expect(parseBrandsQuery({ sort: 'banana' }).sort).toBe('title')
   })

   it('defaults to page 1', () => {
      expect(parseBrandsQuery({}).page).toBe(1)
   })

   it('parses a positive page number', () => {
      expect(parseBrandsQuery({ page: '3' }).page).toBe(3)
      expect(parseBrandsQuery({ page: '42' }).page).toBe(42)
   })

   it('falls back to page 1 for zero, negatives and junk', () => {
      expect(parseBrandsQuery({ page: '0' }).page).toBe(1)
      expect(parseBrandsQuery({ page: '-2' }).page).toBe(1)
      expect(parseBrandsQuery({ page: 'abc' }).page).toBe(1)
      expect(parseBrandsQuery({ page: '2.5' }).page).toBe(2)
   })
})

describe('hasActiveBrandFilters', () => {
   it('is false with no params', () => {
      expect(hasActiveBrandFilters(parseBrandsQuery({}))).toBe(false)
   })

   it('counts each non-default filter', () => {
      expect(hasActiveBrandFilters(parseBrandsQuery({ q: 'x' }))).toBe(true)
      expect(
         hasActiveBrandFilters(parseBrandsQuery({ products: 'with' }))
      ).toBe(true)
      expect(
         hasActiveBrandFilters(parseBrandsQuery({ products: 'without' }))
      ).toBe(true)
      expect(
         hasActiveBrandFilters(parseBrandsQuery({ sort: 'products' }))
      ).toBe(true)
   })
})

describe('buildBrandWhere', () => {
   it('returns an empty where when nothing is filtered', () => {
      expect(buildBrandWhere(parseBrandsQuery({}))).toEqual({})
   })

   it('matches the title case-insensitively', () => {
      expect(buildBrandWhere(parseBrandsQuery({ q: 'نایک' }))).toEqual({
         title: { contains: 'نایک', mode: 'insensitive' },
      })
   })

   it('matches brands with / without products', () => {
      expect(buildBrandWhere(parseBrandsQuery({ products: 'with' }))).toEqual({
         products: { some: {} },
      })
      expect(buildBrandWhere(parseBrandsQuery({ products: 'without' }))).toEqual({
         products: { none: {} },
      })
   })

   it('combines the text and products filters', () => {
      expect(
         buildBrandWhere(parseBrandsQuery({ q: 'نایک', products: 'with' }))
      ).toEqual({
         title: { contains: 'نایک', mode: 'insensitive' },
         products: { some: {} },
      })
   })
})

describe('getBrandOrderBy', () => {
   it('orders by title by default', () => {
      expect(getBrandOrderBy('title')).toEqual([{ title: 'asc' }])
   })

   it('orders by product count with a title tiebreak', () => {
      expect(getBrandOrderBy('products')).toEqual([
         { products: { _count: 'desc' } },
         { title: 'asc' },
      ])
   })
})

describe('buildBrandsPageUrl', () => {
   it('carries the params plus the requested page', () => {
      expect(buildBrandsPageUrl({ q: 'نایک', products: 'with' }, 3)).toBe(
         `/admin/brands?q=${encodeURIComponent('نایک')}&products=with&page=3`
      )
   })

   it('skips empty values', () => {
      expect(buildBrandsPageUrl({ q: '', sort: 'products' }, 2)).toBe(
         '/admin/brands?sort=products&page=2'
      )
   })
})

describe('BRANDS_PAGE_SIZE', () => {
   it('matches the orders page size', () => {
      expect(BRANDS_PAGE_SIZE).toBe(12)
   })
})

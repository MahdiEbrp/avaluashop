import {
   CATEGORIES_PAGE_SIZE,
   buildCategoriesPageUrl,
   countCategoryNodes,
   filterCategoryTree,
   hasActiveCategoryFilters,
   parseCategoriesQuery,
} from '@/lib/admin/categories'
import type { CategoryNode } from '@/lib/category-tree'

const node = (
   id: string,
   parentId: string | null,
   sortOrder: number,
   title: string,
   children: CategoryNode[] = [],
   extra: Partial<CategoryNode> = {}
): CategoryNode => ({
   id,
   title,
   description: null,
   image: null,
   parentId,
   sortOrder,
   isActive: true,
   productCount: 0,
   children,
   ...extra,
})

const tree = (): CategoryNode[] => [
   node('r1', null, 0, 'زیورآلات', [
      node('c1', 'r1', 0, 'گردنبند', [], { productCount: 3, isActive: false }),
      node('c2', 'r1', 1, 'گوشواره', [], { productCount: 0 }),
   ]),
   node('r2', null, 1, 'کیف', [], { productCount: 5 }),
]

describe('parseCategoriesQuery', () => {
   it('defaults to no filters and the default sort', () => {
      expect(parseCategoriesQuery({})).toEqual({
         q: undefined,
         isActive: undefined,
         hasProducts: undefined,
         sort: 'default',
         page: 1,
      })
   })

   it('trims, caps and case-folds the query lazily', () => {
      expect(parseCategoriesQuery({ q: '  کیف  ' }).q).toBe('کیف')
      expect(parseCategoriesQuery({ q: ' '.repeat(3) }).q).toBeUndefined()
      expect(parseCategoriesQuery({ q: 'a'.repeat(150) }).q).toHaveLength(100)
   })

   it('maps the status param to a boolean', () => {
      expect(parseCategoriesQuery({ status: 'active' }).isActive).toBe(true)
      expect(parseCategoriesQuery({ status: 'inactive' }).isActive).toBe(false)
      expect(parseCategoriesQuery({ status: 'banana' }).isActive).toBeUndefined()
   })

   it('maps the products param to a boolean', () => {
      expect(parseCategoriesQuery({ products: 'with' }).hasProducts).toBe(true)
      expect(parseCategoriesQuery({ products: 'without' }).hasProducts).toBe(false)
      expect(parseCategoriesQuery({ products: 'banana' }).hasProducts).toBeUndefined()
   })

   it('only honours known sort values', () => {
      expect(parseCategoriesQuery({ sort: 'title' }).sort).toBe('title')
      expect(parseCategoriesQuery({ sort: 'products' }).sort).toBe('products')
      expect(parseCategoriesQuery({ sort: 'banana' }).sort).toBe('default')
   })
})

describe('hasActiveCategoryFilters', () => {
   it('is false with no params', () => {
      expect(hasActiveCategoryFilters(parseCategoriesQuery({}))).toBe(false)
   })

   it('counts each non-default filter', () => {
      expect(hasActiveCategoryFilters(parseCategoriesQuery({ q: 'x' }))).toBe(true)
      expect(
         hasActiveCategoryFilters(parseCategoriesQuery({ status: 'active' }))
      ).toBe(true)
      expect(
         hasActiveCategoryFilters(parseCategoriesQuery({ products: 'with' }))
      ).toBe(true)
      expect(
         hasActiveCategoryFilters(parseCategoriesQuery({ sort: 'title' }))
      ).toBe(true)
   })
})

describe('filterCategoryTree', () => {
   it('returns the whole tree when nothing is filtered', () => {
      const filtered = filterCategoryTree(tree(), parseCategoriesQuery({}))

      expect(countCategoryNodes(filtered)).toBe(4)
   })

   it('prunes non-matching branches', () => {
      const filtered = filterCategoryTree(tree(), parseCategoriesQuery({ q: 'کیف' }))

      expect(filtered.map((node) => node.id)).toEqual(['r2'])
   })

   it('keeps ancestors of a matching child', () => {
      const filtered = filterCategoryTree(tree(), parseCategoriesQuery({ q: 'گوشواره' }))

      expect(filtered).toHaveLength(1)
      expect(filtered[0].id).toBe('r1')
      expect(filtered[0].children.map((node) => node.id)).toEqual(['c2'])
   })

   it('filters by active state, keeping branches with matching descendants', () => {
      const filtered = filterCategoryTree(
         tree(),
         parseCategoriesQuery({ status: 'inactive' })
      )

      expect(filtered.map((node) => node.id)).toEqual(['r1'])
      expect(filtered[0].children.map((node) => node.id)).toEqual(['c1'])
   })

   it('filters by product presence on both sides', () => {
      const withProducts = filterCategoryTree(
         tree(),
         parseCategoriesQuery({ products: 'with' })
      )

      expect(withProducts.map((node) => node.id)).toEqual(['r1', 'r2'])
      expect(withProducts[0].children.map((node) => node.id)).toEqual(['c1'])

      const withoutProducts = filterCategoryTree(
         tree(),
         parseCategoriesQuery({ products: 'without' })
      )

      expect(withoutProducts.map((node) => node.id)).toEqual(['r1'])
      expect(withoutProducts[0].children.map((node) => node.id)).toEqual(['c2'])
   })

   it('sorts siblings by title when requested', () => {
      const filtered = filterCategoryTree(
         tree(),
         parseCategoriesQuery({ sort: 'title' })
      )

      const titles = filtered.map((node) => node.title)

      expect(titles).toEqual([...titles].toSorted((a, b) => a.localeCompare(b, 'fa')))
      const childTitles = filtered
         .find((node) => node.id === 'r1')
         ?.children.map((node) => node.title)

      expect(childTitles).toEqual(
         (childTitles ?? []).toSorted((a, b) => a.localeCompare(b, 'fa'))
      )
   })

   it('sorts siblings by product count descending when requested', () => {
      const filtered = filterCategoryTree(
         tree(),
         parseCategoriesQuery({ sort: 'products' })
      )

      expect(filtered.map((node) => node.id)).toEqual(['r2', 'r1'])
      expect(filtered[1].children.map((node) => node.id)).toEqual(['c1', 'c2'])
   })

   it('breaks product-count ties by title', () => {
      const tied = [
         node('t1', null, 0, 'بتا', [], { productCount: 5 }),
         node('t2', null, 1, 'آلفا', [], { productCount: 5 }),
      ]

      const filtered = filterCategoryTree(tied, parseCategoriesQuery({ sort: 'products' }))

      expect(filtered.map((entry) => entry.id)).toEqual(['t2', 't1'])
   })

   it('combines filters and preserves no orphan branches', () => {
      const filtered = filterCategoryTree(
         tree(),
         parseCategoriesQuery({ q: 'گردنبند', status: 'inactive' })
      )

      expect(filtered.map((node) => node.id)).toEqual(['r1'])
      expect(filtered[0].children.map((node) => node.id)).toEqual(['c1'])
   })
})

describe('countCategoryNodes', () => {
   it('counts nested nodes', () => {
      expect(countCategoryNodes(tree())).toBe(4)
      expect(countCategoryNodes([])).toBe(0)
   })
})

describe('parseCategoriesQuery page handling', () => {
   it('defaults to page 1', () => {
      expect(parseCategoriesQuery({}).page).toBe(1)
   })

   it('parses a positive page number', () => {
      expect(parseCategoriesQuery({ page: '3' }).page).toBe(3)
      expect(parseCategoriesQuery({ page: '42' }).page).toBe(42)
   })

   it('falls back to page 1 for zero, negatives and junk', () => {
      expect(parseCategoriesQuery({ page: '0' }).page).toBe(1)
      expect(parseCategoriesQuery({ page: '-2' }).page).toBe(1)
      expect(parseCategoriesQuery({ page: 'abc' }).page).toBe(1)
      expect(parseCategoriesQuery({ page: '2.5' }).page).toBe(2)
   })
})

describe('buildCategoriesPageUrl', () => {
   it('carries the params plus the requested page', () => {
      expect(
         buildCategoriesPageUrl({ q: 'کیف', status: 'active' }, 3)
      ).toBe('/admin/categories?q=%DA%A9%DB%8C%D9%81&status=active&page=3')
   })

   it('skips empty values', () => {
      expect(buildCategoriesPageUrl({ q: '', sort: 'title' }, 2)).toBe(
         '/admin/categories?sort=title&page=2'
      )
   })
})

describe('CATEGORIES_PAGE_SIZE', () => {
   it('matches the orders page size', () => {
      expect(CATEGORIES_PAGE_SIZE).toBe(12)
   })
})

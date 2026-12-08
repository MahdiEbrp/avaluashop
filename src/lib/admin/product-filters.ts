import { LOW_STOCK_THRESHOLD } from '@/app/admin/(dashboard)/products/components/constants'
import type { Prisma } from '@/generated/prisma/client'

/**
 * The products list's URL contract, in one place.
 *
 * The page builds its Prisma `where` from these params, and the CSV route
 * builds the same `where` from the same params. Keeping one copy means the
 * export can never disagree with the table about what "filtered" means — a
 * class of bug that shows up as a file with 52 rows under a button that says
 * 124.
 */
export interface ProductSearchParams {
   q?: string
   category?: string
   brand?: string
   availability?: string
   discount?: string
   stock?: string
   page?: string
   per?: string
}

export function buildProductWhere(
   params: ProductSearchParams
): Prisma.ProductWhereInput {
   const where: Prisma.ProductWhereInput = {}

   const q = params.q?.trim()
   if (q) {
      where.OR = [
         { title: { contains: q, mode: 'insensitive' } },
         { id: { equals: q } },
      ]
   }

   if (params.category) {
      where.categories = { some: { id: params.category } }
   }
   if (params.brand) where.brandId = params.brand
   if (params.availability === 'available') where.isAvailable = true
   if (params.availability === 'unavailable') where.isAvailable = false
   if (params.discount === '1') where.discount = { gt: 0 }
   /* The low-stock tab means "1 to the threshold". `lte` included zero, so a
      sold-out product counted as low *and* as out, the two tabs disagreed with
      their own counts, and the low-stock badge overstated the problem. */
   if (params.stock === 'low') {
      where.stock = { gte: 1, lte: LOW_STOCK_THRESHOLD }
   }
   if (params.stock === 'out') where.stock = { equals: 0 }

   return where
}

/** A page number from the URL: anything unparseable falls back to page 1. */
export function parseProductPage(raw: string | undefined): number {
   const parsed = Number.parseInt(raw ?? '', 10)
   return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1
}

export const PRODUCT_PAGE_SIZES = [25, 50, 100] as const
export const DEFAULT_PRODUCT_PAGE_SIZE = 25

/**
 * Rows per page from the URL. Only the three sizes the bar offers are honoured,
 * so `?per=1` cannot be used to hammer the database with tiny queries.
 */
export function parseProductPageSize(raw: string | undefined): number {
   const parsed = Number.parseInt(raw ?? '', 10)
   return PRODUCT_PAGE_SIZES.includes(
      parsed as (typeof PRODUCT_PAGE_SIZES)[number]
   )
      ? parsed
      : DEFAULT_PRODUCT_PAGE_SIZE
}

/** True when at least one filter is narrowing the list. */
export function hasProductFilters(params: ProductSearchParams): boolean {
   return Boolean(
      params.q?.trim() ||
      params.category ||
      params.brand ||
      params.availability ||
      params.discount === '1' ||
      params.stock
   )
}

/**
 * Which segment tab is selected. The tabs are filters, so the tab is derived
 * from the same params the query reads — there is no second source of truth to
 * fall out of sync with the table.
 */
export function activeProductTab(params: ProductSearchParams): string {
   if (params.stock === 'out') return 'out'
   if (params.stock === 'low') return 'low'
   if (params.discount === '1') return 'discounted'
   if (params.availability === 'available') return 'active'
   return 'all'
}

/**
 * A URL template for the same list at another page, with `{page}` left for the
 * pager to fill in.
 *
 * Empty values are dropped so the address bar stays readable. The result is a
 * *string*, not a builder function: `PaginationBar` is a Client Component, and
 * a function handed to it from this Server Component is not serialisable —
 * that mismatch is what answered 500 on `/admin/products`.
 */
export function buildProductPageHrefTemplate(
   params: ProductSearchParams
): string {
   const query = new URLSearchParams()
   for (const [key, value] of Object.entries(params)) {
      /* `per` rides along: paging without it would silently reset the size. */
      if (value) query.set(key, value)
   }
   query.set('page', '{page}')

   return `/admin/products?${query.toString()}`
}

/**
 * The href for one of the segment tabs.
 *
 * A tab is a *filter change*, not a fresh start: it keeps `q`, `category`,
 * `brand` and `per` and only swaps the filter it owns. The hardcoded hrefs did
 * the opposite — clicking «فقط فعال» silently dropped the search box you had
 * just typed into. `page` is dropped on purpose, because a narrower result set
 * may not have a page 4.
 */
export function buildProductTabHref(
   params: ProductSearchParams,
   tab: {
      availability?: string
      stock?: string
      discount?: string
   }
): string {
   const query = new URLSearchParams()

   /* Everything that is not a tab's own filter survives. The three filter keys
      are removed together: a tab sets at most one of them, and carrying the
      others would apply two filters at once (an «active» tab that also required
      `stock=out`, which is empty by construction). */
   for (const key of ['q', 'category', 'brand', 'per'] as const) {
      const value = params[key]
      if (value) query.set(key, value)
   }
   for (const [key, value] of Object.entries(tab)) {
      if (value) query.set(key, value)
   }

   const qs = query.toString()

   return qs ? `/admin/products?${qs}` : '/admin/products'
}

/**
 * A URL template for the same list at another page size, with `{size}` left
 * for the picker. The page is pinned to 1 on purpose: staying on page 3 after
 * a resize can land the user on a page that no longer exists.
 */
export function buildProductSizeHrefTemplate(
   params: ProductSearchParams
): string {
   const query = new URLSearchParams()
   for (const [key, value] of Object.entries(params)) {
      /* `page` is replaced by the pinned 1 below, not carried through. */
      if (key !== 'page' && key !== 'per' && value) query.set(key, value)
   }
   query.set('per', '{size}')
   query.set('page', '1')

   return `/admin/products?${query.toString()}`
}

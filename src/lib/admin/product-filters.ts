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
   /** Column key from `PRODUCT_SORT_KEYS`; anything else is ignored. */
   sort?: string
   /** `asc` or `desc`. Absent means the key's own default. */
   dir?: string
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

/**
 * The columns the table lets you sort by, and the Prisma field each one maps
 * to. A whitelist, not a lookup on the raw URL string: `orderBy` is passed
 * straight to Prisma, so an unchecked `?sort=` is a way to sort by — and thus
 * probe — a column the table never shows.
 *
 * Keys are the same identifiers the header cells use, so the URL, the
 * `aria-sort` and the `orderBy` cannot drift apart.
 */
export const PRODUCT_SORT_KEYS = {
   title: { field: 'title', defaultDir: 'asc' },
   priceValue: { field: 'price', defaultDir: 'desc' },
   stock: { field: 'stock', defaultDir: 'asc' },
   sales: { field: '_count', defaultDir: 'desc' },
   /* Sorting by a relation's field is not the same shape as the others, so it
      is described separately rather than forced into `field`. */
} as const satisfies Record<string, { field: string; defaultDir: 'asc' | 'desc' }>

export type ProductSortKey = keyof typeof PRODUCT_SORT_KEYS
export type SortDirection = 'asc' | 'desc'

/** The newest-first order the list has always used, and still falls back to. */
export const DEFAULT_PRODUCT_ORDER: Prisma.ProductOrderByWithRelationInput = {
   createdAt: 'desc',
}

export function isProductSortKey(value: string | undefined): value is ProductSortKey {
   return value !== undefined && value in PRODUCT_SORT_KEYS
}

/**
 * A remembered sort: the column and direction the URL is asking for. Returns
 * `null` for "no sort", which is not the same as "sort by createdAt desc" —
 * the header needs to know that no column is the active one so it does not put
 * a triangle on a column the user never clicked.
 */
export function parseProductSort(
   params: ProductSearchParams
): { key: ProductSortKey; dir: SortDirection } | null {
   if (!isProductSortKey(params.sort)) return null

   const dir =
      params.dir === 'asc' || params.dir === 'desc'
         ? params.dir
         : PRODUCT_SORT_KEYS[params.sort].defaultDir

   return { key: params.sort, dir }
}

/** The Prisma `orderBy` for a remembered sort, or the default newest-first. */
export function buildProductOrderBy(
   params: ProductSearchParams
): Prisma.ProductOrderByWithRelationInput {
   const sort = parseProductSort(params)
   if (!sort) return DEFAULT_PRODUCT_ORDER

   if (sort.key === 'sales') return { orders: { _count: sort.dir } }

   /* A computed key is already assignable to Prisma's order-by shape; the
      assertion that used to be here was a no-op the linter was right to flag. */
   return { [PRODUCT_SORT_KEYS[sort.key].field]: sort.dir }
}

function flipDirection(dir: SortDirection): SortDirection {
   return dir === 'asc' ? 'desc' : 'asc'
}

/**
 * The href that sorts by `key`, flipping direction when it is already active.
 *
 * Sorting is not paging: `page` is dropped, because row 1 of a new order is a
 * different product and keeping the page would show the middle of the list.
 * Filters survive, which is the opposite of what a naive `href="/admin/products?sort=…"`
 * does.
 */
export function buildProductSortHref(
   params: ProductSearchParams,
   key: ProductSortKey
): string {
   const current = parseProductSort(params)
   const dir: SortDirection =
      current?.key === key
         ? flipDirection(current.dir)
         : PRODUCT_SORT_KEYS[key].defaultDir

   const query = new URLSearchParams()
   for (const name of ['q', 'category', 'brand', 'availability', 'discount', 'stock', 'per'] as const) {
      const value = params[name]
      if (value) query.set(name, value)
   }
   query.set('sort', key)
   query.set('dir', dir)

   return `/admin/products?${query.toString()}`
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
   /* `sort`/`dir` ride along too: switching from «همه» to «کم‌موجود» should
      keep the price ordering the user just chose, not silently reset it to
      newest-first. */
   for (const key of ['q', 'category', 'brand', 'per', 'sort', 'dir'] as const) {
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

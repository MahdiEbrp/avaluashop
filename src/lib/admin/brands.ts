import type { Prisma } from '@/generated/prisma/client'

/**
 * Shared query contract for the admin brands list — used by the RSC page
 * (`/admin/brands`).
 *
 * Supported params (all optional):
 *   q         title contains, case-insensitive (Persian)
 *   products  'with' | 'without' — brands that own / do not own any product
 *   sort      'title' (نام برند، الفبایی — default) | 'products' (بیشترین محصول)
 *   page      1-based page number (non-numeric / <1 → 1)
 */

export const BRANDS_PAGE_SIZE = 12

export interface BrandsSearchParams {
   q?: string
   products?: string
   sort?: string
   page?: string
}

export type BrandSort = 'title' | 'products'

export interface BrandsQuery {
   q?: string
   hasProducts?: boolean
   sort: BrandSort
   page: number
}

export const DEFAULT_BRAND_SORT: BrandSort = 'title'

const SORTS = new Set<BrandSort>(['title', 'products'])

function trim(value: string | undefined): string | undefined {
   const trimmed = value?.trim()

   return trimmed ? trimmed.slice(0, 100) : undefined
}

function productsFilter(value: string | undefined): boolean | undefined {
   if (value === 'with') return true
   if (value === 'without') return false

   return undefined
}

export function parseBrandsQuery(params: BrandsSearchParams): BrandsQuery {
   const sort =
      params.sort && SORTS.has(params.sort as BrandSort)
         ? (params.sort as BrandSort)
         : DEFAULT_BRAND_SORT

   const requestedPage = Number.parseInt(params.page ?? '1', 10)

   return {
      q: trim(params.q),
      hasProducts: productsFilter(params.products),
      sort,
      page: Number.isFinite(requestedPage) && requestedPage >= 1 ? requestedPage : 1,
   }
}

/** Counts non-default filter state — sorting by title is free of charge. */
export const hasActiveBrandFilters = (query: BrandsQuery): boolean =>
   Boolean(
      query.q ||
         query.hasProducts !== undefined ||
         query.sort !== DEFAULT_BRAND_SORT
   )

export function buildBrandWhere(query: BrandsQuery): Prisma.BrandWhereInput {
   const where: Prisma.BrandWhereInput = {}
   if (query.q) {
      where.title = { contains: query.q, mode: 'insensitive' }
   }
   if (query.hasProducts === true) {
      where.products = { some: {} }
   } else if (query.hasProducts === false) {
      where.products = { none: {} }
   }

   return where
}

export function getBrandOrderBy(
   sort: BrandsQuery['sort']
): Prisma.BrandOrderByWithRelationInput[] {
   if (sort === 'products') {
      return [{ products: { _count: 'desc' } }, { title: 'asc' }]
   }

   return [{ title: 'asc' }]
}

/** Raw-params page URL helper shared by the page footer links. */
export function buildBrandsPageUrl(params: BrandsSearchParams, page: number) {
   const query = new URLSearchParams()
   for (const [key, value] of Object.entries({ ...params, page: String(page) })) {
      if (value) query.set(key, value)
   }

   return `/admin/brands?${query.toString()}`
}

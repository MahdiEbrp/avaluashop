import { Heading } from '@/components/native/heading'
import { ProductCard } from '@/components/product/product-card'
import { resolveEffectiveAttributes } from '@/lib/effective-attributes'
import prisma from '@/lib/prisma'
import {
   FILTERABLE_FACET_TYPES,
   buildAttributeFacetClauses,
   buildNumericFacetClauses,
   groupAttributeFacets,
   groupNumericFacets,
   isImpossibleRange,
   listingQuery,
   parseAttributeFilters,
   FACET_EXPANDED_PARAM,
   parseExpandedFacets,
   parseNumericRanges,
   rangeParamsOf,
} from '@/lib/product-filters'
import type {
   ActiveAttributeFilters,
   ActiveNumericRanges,
   NumericValueRow,
} from '@/lib/product-filters'
import { VARIANT_CARD_INCLUDE, toProductSummary } from '@/lib/product-mapper'
import { getRatingSummaries } from '@/lib/ratings'
import { normalizeSearchInput, searchVariants } from '@/lib/search'
import { SearchIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { getTranslations } from 'next-intl/server'
import Link from 'next/link'

import {
   ListingFilters,
   filterBadge,
} from './components/listing-filters'
import {
   AvailableToggle,
   BrandsCombobox,
   CategoriesCombobox,
   SortBy,
} from './components/options'

export const dynamic = 'force-dynamic'

const PAGE_SIZE = 12

type ProductsSearchParams = Record<string, string | string[] | undefined>

/** Listing filters kept across pagination; attribute keys hold value lists. */
type ProductsFilters = Record<string, string | string[] | undefined>

function toPage(raw: unknown): number {
   const parsed = typeof raw === 'string' ? Number.parseInt(raw, 10) : 1
   if (!Number.isFinite(parsed) || parsed < 1) return 1
   return Math.min(parsed, 100_000)
}

function toFilterValue(raw: unknown): string | undefined {
   return typeof raw === 'string' && raw.length > 0 && raw.length <= 120
      ? raw
      : undefined
}

function toSearchQuery(raw: unknown): string | undefined {
   const value = toFilterValue(raw)
   return value ? normalizeSearchInput(value).slice(0, 80) : undefined
}

function pageHref(page: number, filters: ProductsFilters) {
   const params = new URLSearchParams()

   for (const [key, value] of Object.entries(filters)) {
      if (Array.isArray(value)) {
         for (const entry of value) params.append(key, entry)
      } else if (value) {
         params.set(key, value)
      }
   }

   params.set('page', String(page))
   return `/products?${params.toString()}`
}

/**
 * Search terms expanded into the spellings Persian keyboards produce (see
 * `src/lib/search.ts`), as Prisma `OR` branches: title, description, brand
 * and keywords. `[]` when the query is empty, so the caller omits the
 * condition instead of sending an empty `OR: []`.
 */
function searchOrClauses(query: string | undefined) {
   const variants = query ? searchVariants(query) : []

   return variants.flatMap((variant) => [
      { title: { contains: variant, mode: 'insensitive' as const } },
      {
         description: {
            contains: variant,
            mode: 'insensitive' as const,
         },
      },
      {
         brand: {
            is: {
               title: {
                  contains: variant,
                  mode: 'insensitive' as const,
               },
            },
         },
      },
      { keywords: { has: variant } },
   ])
}

/**
 * The catalogue lists **every** category an administrator creates.
 *
 * It used to be pinned to a fixed list of women's-accessory categories from the
 * message file, so a new category never appeared in the shop and a product in it
 * was invisible even though the admin panel showed it as published.
 *
 * `brand` is an exact title match (the brand-strip and brand links pass the
 * title), while `q` is the fuzzy multi-spelling search.
 */
function buildProductsWhere(
   isAvailable: string | undefined,
   category: string | undefined,
   brand: string | undefined,
   query: string | undefined
) {
   const or = searchOrClauses(query)

   return {
      /* Drafts and archived products never appear in the shop, regardless of
         the isAvailable filter. */
      status: 'PUBLISHED' as const,
      isAvailable: isAvailable === 'true' ? true : undefined,
      ...(category ? { categories: { some: { title: category } } } : {}),
      ...(brand ? { brand: { is: { title: brand } } } : {}),
      ...(or.length > 0 ? { OR: or } : {}),
   }
}

function ProductsPagination({
   page,
   totalPages,
   filters,
}: Readonly<{
   page: number
   totalPages: number
   filters: ProductsFilters
}>) {
   const t = useTranslations('products')
   const commonT = useTranslations('common')

   if (totalPages <= 1) return null
   return (
      <nav
         aria-label={t('paginationAria')}
         className="mb-10 flex items-center justify-center gap-3"
      >
         {page > 1 ? (
            <Link
               href={pageHref(page - 1, filters)}
               className="rounded-xl border border-border px-4 py-2 text-sm hover:bg-muted"
            >
               {commonT('previous')}
            </Link>
         ) : (
            <span
               aria-disabled="true"
               className="rounded-xl border border-border/50 px-4 py-2 text-sm text-muted-foreground/50"
            >
               {commonT('previous')}
            </span>
         )}
         <span className="text-sm text-muted-foreground">
            {t('pageOf', {
               page: page.toLocaleString('fa-IR'),
               totalPages: totalPages.toLocaleString('fa-IR'),
            })}
         </span>
         {page < totalPages ? (
            <Link
               href={pageHref(page + 1, filters)}
               className="rounded-xl border border-border px-4 py-2 text-sm hover:bg-muted"
            >
               {commonT('next')}
            </Link>
         ) : (
            <span
               aria-disabled="true"
               className="rounded-xl border border-border/50 px-4 py-2 text-sm text-muted-foreground/50"
            >
               {commonT('next')}
            </span>
         )}
      </nav>
   )
}

/**
 * Load the NUMBER rows behind the range controls. Split out of the component
 * because it is a plain query with no view state, and keeping it here holds
 * the component's cognitive complexity under the project's limit.
 */
async function loadNumericRows(
   definitions: { id: string }[],
   baseWhere: ReturnType<typeof buildProductsWhere>
): Promise<NumericValueRow[]> {
   /* Both branches resolve to `NumericValueRow[]`. Returning a bare `[]` on one
      path and a Prisma promise on the other makes the inferred return type a
      union, which the linter flags — correctly — once Prisma's real types are
      available instead of `any`. */
   if (definitions.length === 0) return []
   return await prisma.productAttributeValue.findMany({
      where: {
         product: baseWhere,
         definition: { id: { in: definitions.map((d) => d.id) } },
         valueNumber: { not: null },
      },
      select: {
         productId: true,
         valueNumber: true,
         definition: {
            select: { id: true, key: true, name: true, unit: true },
         },
      },
   })
}

/**
 * Read and validate the listing's own query parameters, and turn `sort` into
 * the Prisma `orderBy` it implies. Pure, so the component body stays a list of
 * "parse, load, render" steps rather than a pile of branches.
 */
function parseListingParams(params: ProductsSearchParams) {
   const sort = toFilterValue(params.sort)
   let orderBy:
      | { price: 'asc' | 'desc' }
      | ({ isFeatured: 'desc' } | { createdAt: 'desc' })[] = [
      { isFeatured: 'desc' },
      { createdAt: 'desc' },
   ]
   if (sort === 'most_expensive') orderBy = { price: 'desc' }
   else if (sort === 'least_expensive') orderBy = { price: 'asc' }
   return {
      sort,
      orderBy,
      isAvailable: toFilterValue(params.isAvailable),
      category: toFilterValue(params.category),
      brand: toFilterValue(params.brand),
      query: toSearchQuery(params.q),
      requestedPage: toPage(params.page),
   }
}

/**
 * Everything the listing needs to draw its filter controls: the category and
 * brand comboboxes, the chip facets and the numeric ranges.
 *
 * Facets come from everything matching the NON-attribute filters (search,
 * category, availability), so a chip list never narrows itself; only the
 * selected `attr.<key>` values constrain the result set. When a category is
 * selected, just the attributes linked to it are offered.
 *
 * Kept out of the component on purpose: it is pure data access, and inlining
 * it pushed the component's cognitive complexity past the project's limit.
 */
async function loadFacets(
   baseWhere: ReturnType<typeof buildProductsWhere>,
   category: string | undefined,
   activeAttributes: ActiveAttributeFilters,
   activeRanges: ActiveNumericRanges
) {
   /* Filtering by a category means filtering by everything under it *and* by
      the attributes that category inherits. `inheritedScope` is the set of
      definition ids reachable from the picked category's branch plus the
      globals; a global attribute has no category link at all, so a plain
      `categories.some` would hide it from every filtered listing. */
   const categoryNode = category
      ? await prisma.category.findFirst({
           where: { title: category },
           select: { id: true },
        })
      : null
   const inheritedScope = categoryNode
      ? await scopedAttributeIds(categoryNode.id)
      : null

   const attributeScope = inheritedScope
      ? {
           OR: [
              { id: { in: inheritedScope } },
              /* A global applies even with no link, so it is in the set; the
                 `OR` above already covers it, and this branch keeps an
                 unlinked-but-effective attribute visible if the resolver's
                 output ever narrows. */
              { isGlobal: true },
           ],
        }
      : {}
   const [categories, brands, facetDefinitions, numericDefinitions] =
      await Promise.all([
         prisma.category.findMany({
            select: { id: true, title: true },
            orderBy: { title: 'asc' },
         }),
         prisma.brand.findMany({
            where: { products: { some: { status: 'PUBLISHED' } } },
            select: { id: true, title: true },
            orderBy: { title: 'asc' },
         }),
         prisma.attributeDefinition.findMany({
            where: {
               isFilterable: true,
               isActive: true,
               type: { in: [...FILTERABLE_FACET_TYPES] },
               ...attributeScope,
            },
            select: { id: true },
         }),
         /* NUMBER definitions carry `unit` for the range control and are read
            from `valueNumber` instead of options, so they are queried
            separately rather than widening the chip select above. */
         prisma.attributeDefinition.findMany({
            where: {
               isFilterable: true,
               isActive: true,
               type: 'NUMBER',
               ...attributeScope,
            },
            select: { id: true, key: true, name: true, unit: true },
         }),
      ])
   const facetRows =
      facetDefinitions.length > 0
         ? await prisma.productAttributeValue.findMany({
              where: {
                 product: baseWhere,
                 definition: {
                    id: { in: facetDefinitions.map((d) => d.id) },
                 },
              },
              select: {
                 productId: true,
                 valueBoolean: true,
                 definition: {
                    select: { id: true, key: true, name: true, type: true },
                 },
                 option: {
                    select: {
                       id: true,
                       value: true,
                       label: true,
                       colorCode: true,
                    },
                 },
              },
           })
         : []
   return {
      categories,
      brands,
      facets: groupAttributeFacets(facetRows, activeAttributes),
      numericFacets: groupNumericFacets(
         await loadNumericRows(numericDefinitions, baseWhere),
         activeRanges
      ),
   }
}

/**
 * Definition ids a category inherits: its own links, every ancestor's, and
 * the globals.
 *
 * The resolver is the same one the publish gate and the product wizard use.
 * Reimplementing «also include the parent's» here is exactly how the four
 * copies of this rule diverged the first time.
 */
async function scopedAttributeIds(categoryId: string): Promise<string[]> {
   const [nodes, links, globals] = await Promise.all([
      prisma.category.findMany({ select: { id: true, parentId: true } }),
      prisma.categoryAttribute.findMany({
         include: {
            attribute: {
               select: {
                  id: true,
                  name: true,
                  key: true,
                  type: true,
                  unit: true,
                  isActive: true,
                  isGlobal: true,
                  isFilterable: true,
                  isRequired: true,
                  showOnProductPage: true,
                  groupId: true,
               },
            },
         },
      }),
      prisma.attributeDefinition.findMany({
         where: { isGlobal: true },
         select: {
            id: true,
            name: true,
            key: true,
            type: true,
            unit: true,
            isActive: true,
            isGlobal: true,
            isFilterable: true,
            isRequired: true,
            showOnProductPage: true,
            groupId: true,
         },
      }),
   ])

   return resolveEffectiveAttributes([categoryId], nodes, links, globals).map(
      (attribute) => attribute.id
   )
}

export default async function Products({
   searchParams,
}: Readonly<{
   searchParams: Promise<ProductsSearchParams>
}>) {
   const params = (await searchParams) ?? {}
   const t = await getTranslations('products')
   const { sort, isAvailable, category, brand, query, requestedPage, orderBy } =
      parseListingParams(params)
   const activeAttributes = parseAttributeFilters(params)
   const expandedFacets = parseExpandedFacets(
      typeof params[FACET_EXPANDED_PARAM] === 'string'
         ? params[FACET_EXPANDED_PARAM]
         : undefined
   )
   const activeRanges = parseNumericRanges(params)
   const baseWhere = buildProductsWhere(isAvailable, category, brand, query)

   /* Facets come from everything matching the NON-attribute filters (search,
      category, availability), so a chip list never narrows itself; only the
      selected `attr.<key>` values constrain the result set. When a category is
      selected, just the attributes linked to it are offered. */
   const { categories, brands, facets, numericFacets } = await loadFacets(
      baseWhere,
      category,
      activeAttributes,
      activeRanges
   )
   /* A backwards range matches nothing by definition. Answering with an empty
      list looks like «no products fit» when the truth is «the URL is wrong»,
      so the page says so explicitly instead. */
   const impossibleRange = numericFacets.some((facet) =>
      isImpossibleRange(activeRanges[facet.key])
   )
   /* `buildNumericFacetClauses` already drops an impossible range, so the
      `where` below needs no guard of its own — `impossibleRange` exists purely
      to explain the empty result to the user. */
   const attributeClauses = [
      ...buildAttributeFacetClauses(activeAttributes, facets),
      ...buildNumericFacetClauses(activeRanges, numericFacets),
   ]
   const where =
      attributeClauses.length === 0
         ? baseWhere
         : { ...baseWhere, AND: attributeClauses }

   const totalProducts = await prisma.product.count({ where })

   const totalPages = Math.max(1, Math.ceil(totalProducts / PAGE_SIZE))
   const page =
      totalProducts > 0 ? Math.min(requestedPage, totalPages) : requestedPage
   const products = await prisma.product.findMany({
      where,
      orderBy,
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { brand: true, categories: true, ...VARIANT_CARD_INCLUDE },
   })

   const ratings = await getRatingSummaries(
      products.map((product) => product.id)
   )
   const summaries = products.map((product) =>
      toProductSummary(product, ratings.get(product.id))
   )

   /* Attribute selections as a flat record (`attr.<key>` → values) so
      pagination links and the search form's hidden inputs preserve them. */
   const attributeParams: ProductsFilters = Object.fromEntries(
      Object.entries(activeAttributes).map(([key, values]) => [
         `attr.${key}`,
         values,
      ])
   )
   /* Numeric selections flatten the same way (`min_<key>` / `max_<key>`) so
      pagination and the search form preserve them too. */
   const rangeParams: ProductsFilters = rangeParamsOf(activeRanges)
   const filters: ProductsFilters = {
      q: query,
      sort,
      category,
      brand,
      isAvailable,
      ...rangeParams,
      ...attributeParams,
   }
   const baseQuery = listingQuery({
      q: query,
      sort,
      category,
      brand,
      isAvailable,
   })
   const facetQuery = listingQuery({
      q: query,
      sort,
      category,
      brand,
      isAvailable,
      attributes: activeAttributes,
      ranges: activeRanges,
      expandedFacets,
   })

   return (
      <div dir="rtl">
         <Heading title={t('title')} description={t('description')} />
         <form
            action="/products"
            method="get"
            className="mb-5 flex flex-col gap-2 sm:flex-row"
         >
            <label htmlFor="product-search" className="sr-only">
               {t('searchLabel')}
            </label>
            <div className="flex min-h-11 flex-1 items-center gap-2 rounded-xl border border-border bg-card px-3 focus-within:ring-2 focus-within:ring-ring">
               <SearchIcon
                  className="h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
               />
               <input
                  id="product-search"
                  name="q"
                  type="search"
                  maxLength={80}
                  defaultValue={query}
                  placeholder={t('searchPlaceholder')}
                  className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
               />
            </div>
            {sort ? <input type="hidden" name="sort" value={sort} /> : null}
            {category ? (
               <input type="hidden" name="category" value={category} />
            ) : null}
            {brand ? <input type="hidden" name="brand" value={brand} /> : null}
            {isAvailable ? (
               <input type="hidden" name="isAvailable" value={isAvailable} />
            ) : null}
            {Object.entries(rangeParams).map(([name, value]) => (
               <input key={name} type="hidden" name={name} value={value} />
            ))}
            {Object.entries(activeAttributes).flatMap(([key, values]) =>
               values.map((value) => (
                  <input
                     key={`${key}:${value}`}
                     type="hidden"
                     name={`attr.${key}`}
                     value={value}
                  />
               ))
            )}
            <button
               type="submit"
               className="min-h-11 rounded-xl bg-primary px-6 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
               {t('searchButton')}
            </button>
            {query ? (
               <Link
                  href={pageHref(1, {
                     sort,
                     category,
                     brand,
                     isAvailable,
                     ...attributeParams,
                  })}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border px-4 text-sm text-muted-foreground hover:bg-muted"
               >
                  {t('clearSearch')}
               </Link>
            ) : null}
         </form>
         <div className="mb-5 grid grid-cols-2 gap-2 md:grid-cols-4">
            <SortBy initialData={sort} />
            <CategoriesCombobox
               initialCategory={category}
               categories={categories}
            />
            <BrandsCombobox initialBrand={brand} brands={brands} />
            <AvailableToggle initialData={isAvailable} />
         </div>
         {/* Filters in a `<details>` on a phone, a sticky column on desktop.
            The sheet starts closed: the old layout pushed the grid most of a
            screen down on every phone. Native `summary` toggle, no JS. */}
         <details className="mb-5 rounded-2xl border border-border bg-card p-4 lg:hidden">
            <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold">
               {t('filtersTitle')}
               <span className="text-xs text-muted-foreground tabular-nums">
                  {t('filtersCount', { count: filterBadge(facets) })}
               </span>
            </summary>
            <div className="mt-3">
               <ListingFilters
                  facets={facets}
                  numericFacets={numericFacets}
                  query={facetQuery}
                  baseQuery={baseQuery}
                  expandedKeys={expandedFacets}
                  impossibleRange={impossibleRange}
                  labels={{
                  facetTitle: t('facetTitle'),
                  clearFacets: t('clearFacets'),
                  yes: t('facetYes'),
                  no: t('facetNo'),
                  more: t('facetMore'),
                  less: t('facetLess'),
                  activeFilters: t('facetActiveFilters'),
                  remove: t('facetRemove'),
                  rangeTitle: t('rangeTitle'),
                  rangeInvalid: t('rangeInvalid'),
                  rangeMin: t('rangeMin'),
                  rangeMax: t('rangeMax'),
                  rangeApply: t('rangeApply'),
                  rangeUnitHint: t('rangeUnitHint'),
               }}
               />
            </div>
         </details>

         <div className="lg:grid lg:grid-cols-(--grid-listing) lg:items-start lg:gap-6">
            {/* Sticky on desktop, and only as tall as its content: `top-20`
               clears the topbar the same way the wizard's aside does. */}
            {/* `data-testid` because the panel is deliberately rendered twice
               (sheet + sidebar); a test that means «the filters» has to pick
               one, and the sidebar is the one that is visible on desktop. */}
            <aside
               data-testid="listing-filters"
               className="hidden lg:sticky lg:top-20 lg:block"
            >
               <ListingFilters
                  facets={facets}
               numericFacets={numericFacets}
               query={facetQuery}
               baseQuery={baseQuery}
               expandedKeys={expandedFacets}
               impossibleRange={impossibleRange}
                  labels={{
                  facetTitle: t('facetTitle'),
                  clearFacets: t('clearFacets'),
                  yes: t('facetYes'),
                  no: t('facetNo'),
                  more: t('facetMore'),
                  less: t('facetLess'),
                  activeFilters: t('facetActiveFilters'),
                  remove: t('facetRemove'),
                  rangeTitle: t('rangeTitle'),
                  rangeInvalid: t('rangeInvalid'),
                  rangeMin: t('rangeMin'),
                  rangeMax: t('rangeMax'),
                  rangeApply: t('rangeApply'),
                  rangeUnitHint: t('rangeUnitHint'),
               }}
               />
            </aside>
            <div className="min-w-0">
            <div className="mb-4 flex items-center justify-between gap-3 text-sm text-muted-foreground">
               <p>
                  {t('foundCount', {
                     count: totalProducts.toLocaleString('fa-IR'),
                  })}
               </p>
               {query ? (
                  <p className="truncate">{t('resultsFor', { query })}</p>
               ) : null}
            </div>
            {summaries.length > 0 ? (
               <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4">
                  {summaries.map((summary) => (
                     <ProductCard key={summary.id} product={summary} />
                  ))}
               </div>
            ) : (
               <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center">
                  <p className="font-semibold">
                     {query || brand || Object.keys(activeAttributes).length > 0
                        ? t('noQueryResults')
                        : t('noCategoryProducts')}
                  </p>
                  <p className="mt-2 text-sm text-muted-foreground">
                     {t('emptyHint')}
                  </p>
               </div>
            )}
               <ProductsPagination
                  page={page}
                  totalPages={totalPages}
                  filters={filters}
               />
            </div>
         </div>
      </div>
   )
}

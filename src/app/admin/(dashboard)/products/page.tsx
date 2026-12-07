import { AdminPage, AdminPageSection } from '@/components/admin/shared/page-shell'
import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { SegmentTabs } from '@/components/admin/shared/segment-tabs'
import { Button } from '@/components/admin/ui/button'
import prisma from '@/lib/prisma'
import type { Prisma } from '@/generated/prisma/client'
import { PlusIcon } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import Link from 'next/link'

import { ExportCsvButton } from './components/export-csv-button'
import { ProductsFilters } from './components/filters'
import { LOW_STOCK_THRESHOLD } from './components/constants'
import { type ProductColumn, ProductsTable } from './components/table'

export const dynamic = 'force-dynamic'

const PAGE_SIZE = 12

interface SearchParams {
   q?: string
   category?: string
   brand?: string
   availability?: string
   discount?: string
   stock?: string
   page?: string
}

function parsePage(raw: string | undefined): number {
   const parsed = Number.parseInt(raw ?? '1', 10)
   return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1
}

function buildWhere(params: SearchParams): Prisma.ProductWhereInput {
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
   if (params.stock === 'low') where.stock = { lte: LOW_STOCK_THRESHOLD }
   if (params.stock === 'out') where.stock = { equals: 0 }
   return where
}

/**
 * Which segment tab is selected. The tabs are filters, so the tab is derived
 * from the same params the table reads — there is no separate state to drift.
 */
function activeTabId(params: SearchParams): string {
   if (params.stock === 'out') return 'out'
   if (params.stock === 'low') return 'low'
   if (params.discount === '1') return 'discounted'
   if (params.availability === 'available') return 'active'
   return 'all'
}

const hasActiveFilters = (params: SearchParams): boolean =>
   Boolean(
      params.q?.trim() ||
         params.category ||
         params.brand ||
         params.availability ||
         params.discount === '1' ||
         params.stock
   )

function buildPageUrl(params: SearchParams, page: number) {
   const query = new URLSearchParams()
   for (const [key, value] of Object.entries({ ...params, page: String(page) })) {
      if (value) query.set(key, value)
   }
   return `/admin/products?${query.toString()}`
}

export default async function ProductsPage({
   searchParams,
}: Readonly<{
   searchParams?: Promise<SearchParams>
}> = {}) {
   const params = (await searchParams) ?? {}
   const page = parsePage(params.page)
   const where = buildWhere(params)
   const filtersActive = hasActiveFilters(params)
   const [t, commonT] = await Promise.all([
      getTranslations('adminProducts'),
      getTranslations('common'),
   ])
   const nf = new Intl.NumberFormat('fa-IR')

   const [
      totalProducts,
      totalAvailable,
      totalLowStock,
      totalOut,
      totalDiscounted,
      filteredCount,
      products,
      categories,
      brands,
   ] = await Promise.all([
      prisma.product.count(),
      prisma.product.count({ where: { isAvailable: true } }),
      prisma.product.count({ where: { stock: { lte: LOW_STOCK_THRESHOLD } } }),
      prisma.product.count({ where: { stock: 0 } }),
      prisma.product.count({ where: { discount: { gt: 0 } } }),
      prisma.product.count({ where }),
      prisma.product.findMany({
         where,
         select: {
            id: true,
            title: true,
            price: true,
            discount: true,
            stock: true,
            isAvailable: true,
            brandId: true,
            images: true,
            categories: { select: { title: true } },
            brand: { select: { title: true } },
            _count: { select: { orders: true } },
         },
         orderBy: { createdAt: 'desc' },
         skip: (page - 1) * PAGE_SIZE,
         take: PAGE_SIZE,
      }),
      prisma.category.findMany({
         select: { id: true, title: true },
         orderBy: { title: 'asc' },
      }),
      prisma.brand.findMany({
         select: { id: true, title: true },
         orderBy: { title: 'asc' },
      }),
   ])

   const totalPages = Math.max(1, Math.ceil(filteredCount / PAGE_SIZE))

   const formattedProducts: ProductColumn[] = products.map((product) => ({
      id: product.id,
      title: product.title,
      priceValue: product.price,
      discountValue: product.discount,
      category: product.categories[0]?.title ?? '—',
      brand: product.brand?.title ?? '—',
      sales: product._count.orders,
      stock: product.stock,
      isAvailable: product.isAvailable,
      image: product.images[0] ?? null,
   }))

   return (
      <AdminPage className="py-6">
         <AdminPageSection>
         <AdminPageHeader
            title={t('pageTitle', { count: nf.format(filteredCount) })}
            description={t('pageDescription')}
            actions={
               <>
                  <ExportCsvButton rows={formattedProducts.map((item) => ({
                     id: item.id,
                     title: item.title,
                     price: item.priceValue,
                     discount: item.discountValue,
                     stock: item.stock,
                     sales: item.sales,
                     isAvailable: item.isAvailable,
                     category: item.category,
                     brand: item.brand,
                  }))} />
                  <Link href="/admin/products/new">
                     <Button>
                        <PlusIcon className="me-2 h-4 w-4" aria-hidden="true" /> {t('addNew')}
                     </Button>
                  </Link>
               </>
            }
         />

         {/* The four stat cards are the table's quick filters now: same numbers,
             same questions, one control instead of a card row above the data. */}
         <SegmentTabs
            label={t('pageDescription')}
            activeId={activeTabId(params)}
            tabs={[
               {
                  id: 'all',
                  label: t('tabAll'),
                  count: nf.format(totalProducts),
                  href: '/admin/products',
               },
               {
                  id: 'active',
                  label: t('tabActive'),
                  count: nf.format(totalAvailable),
                  dot: 'success',
                  href: '/admin/products?availability=available',
               },
               {
                  id: 'low',
                  label: t('tabLow'),
                  count: nf.format(totalLowStock),
                  dot: 'warning',
                  href: '/admin/products?stock=low',
               },
               {
                  id: 'out',
                  label: t('tabOut'),
                  count: nf.format(totalOut),
                  dot: 'danger',
                  href: '/admin/products?stock=out',
               },
               {
                  id: 'discounted',
                  label: t('tabDiscounted'),
                  count: nf.format(totalDiscounted),
                  href: '/admin/products?discount=1',
               },
            ]}
         />

         <ProductsFilters categories={categories} brands={brands} />

         <ProductsTable data={formattedProducts} hasActiveFilters={filtersActive} />

         <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">
               {t('pageOf', { page: nf.format(page), totalPages: nf.format(totalPages) })}
            </span>
            <div className="flex gap-2">
               {page > 1 ? (
                  <Link
                     className="rounded-lg border border-border px-3 py-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                     href={buildPageUrl(params, page - 1)}
                  >
                     {commonT('previous')}
                  </Link>
               ) : (
                  <span
                     aria-disabled="true"
                     className="rounded-lg border border-border px-3 py-2 text-muted-foreground/60"
                  >
                     {commonT('previous')}
                  </span>
               )}
               {page < totalPages ? (
                  <Link
                     className="rounded-lg border border-border px-3 py-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                     href={buildPageUrl(params, page + 1)}
                  >
                     {commonT('next')}
                  </Link>
               ) : (
                  <span
                     aria-disabled="true"
                     className="rounded-lg border border-border px-3 py-2 text-muted-foreground/60"
                  >
                     {commonT('next')}
                  </span>
               )}
            </div>
         </div>
         </AdminPageSection>
      </AdminPage>
   )
}

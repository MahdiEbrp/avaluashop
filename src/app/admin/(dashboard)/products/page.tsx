import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { AdminStats } from '@/components/admin/shared/stats'
import { Button } from '@/components/admin/ui/button'
import prisma from '@/lib/prisma'
import type { Prisma } from '@/generated/prisma/client'
import {
   AlertTriangleIcon,
   BadgePercentIcon,
   CheckCircle2Icon,
   PackageIcon,
   PlusIcon,
} from 'lucide-react'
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
      totalDiscounted,
      filteredCount,
      products,
      categories,
      brands,
   ] = await Promise.all([
      prisma.product.count(),
      prisma.product.count({ where: { isAvailable: true } }),
      prisma.product.count({ where: { stock: { lte: LOW_STOCK_THRESHOLD } } }),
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
      <div className="space-y-4 py-5 sm:py-6">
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

         <AdminStats
            items={[
               {
                  id: 'total',
                  label: t('statsTotal'),
                  value: nf.format(totalProducts),
                  icon: PackageIcon,
               },
               {
                  id: 'available',
                  label: t('statsAvailable'),
                  value: nf.format(totalAvailable),
                  tone: 'success',
                  icon: CheckCircle2Icon,
               },
               {
                  id: 'low',
                  label: t('statsLowStock'),
                  value: nf.format(totalLowStock),
                  tone: 'warning',
                  icon: AlertTriangleIcon,
               },
               {
                  id: 'discounted',
                  label: t('statsDiscounted'),
                  value: nf.format(totalDiscounted),
                  icon: BadgePercentIcon,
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
      </div>
   )
}

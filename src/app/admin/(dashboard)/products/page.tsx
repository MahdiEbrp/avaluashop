import { PaginationBar } from '@/components/admin/shared/pagination-bar'
import { AdminPage, AdminPageSection } from '@/components/admin/shared/page-shell'
import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { SegmentTabs } from '@/components/admin/shared/segment-tabs'
import { Button } from '@/components/admin/ui/button'
import {
   activeProductTab,
   buildProductPageHrefTemplate,
   buildProductSizeHrefTemplate,
   buildProductWhere,
   hasProductFilters,
   parseProductPage,
   parseProductPageSize,
   type ProductSearchParams,
} from '@/lib/admin/product-filters'
import prisma from '@/lib/prisma'
import { PlusIcon } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import Link from 'next/link'

import { ExportCsvButton } from './components/export-csv-button'
import { ProductsFilters } from './components/filters'
import { LOW_STOCK_THRESHOLD } from './components/constants'
import { type ProductColumn, ProductsTable } from './components/table'

export const dynamic = 'force-dynamic'

type SearchParams = ProductSearchParams

export default async function ProductsPage({
   searchParams,
}: Readonly<{
   searchParams?: Promise<SearchParams>
}> = {}) {
   const params = (await searchParams) ?? {}
   const page = parseProductPage(params.page)
   const pageSize = parseProductPageSize(params.per)
   const where = buildProductWhere(params)
   const filtersActive = hasProductFilters(params)
   const t = await getTranslations('adminProducts')

   /* Templates, not functions: `PaginationBar` is a Client Component and a
      function cannot cross that boundary. */
   const hrefTemplate = buildProductPageHrefTemplate(params)
   const sizeTemplate = buildProductSizeHrefTemplate(params)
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
         skip: (page - 1) * pageSize,
         take: pageSize,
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
                  <ExportCsvButton
                     count={filteredCount}
                     params={{ ...params }}
                  />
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
            activeId={activeProductTab(params)}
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

         <PaginationBar
            page={page}
            pageSize={pageSize}
            total={filteredCount}
            hrefTemplate={hrefTemplate}
            sizeTemplate={sizeTemplate}
            actions={
               <ExportCsvButton count={filteredCount} params={{ ...params }} />
            }
         />
         </AdminPageSection>
      </AdminPage>
   )
}

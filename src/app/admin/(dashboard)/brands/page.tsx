import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { AdminStats } from '@/components/admin/shared/stats'
import { Button } from '@/components/admin/ui/button'
import {
   BRANDS_PAGE_SIZE,
   type BrandsSearchParams,
   buildBrandWhere,
   buildBrandsPageUrl,
   getBrandOrderBy,
   hasActiveBrandFilters,
   parseBrandsQuery,
} from '@/lib/admin/brands'
import prisma from '@/lib/prisma'
import {
   PackageCheckIcon,
   PackageIcon,
   PackageXIcon,
   PlusIcon,
   TagIcon,
} from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import Link from 'next/link'

import { BrandFilters } from './components/filters'
import { type BrandColumn, BrandTable } from './components/table'

export const dynamic = 'force-dynamic'

export default async function BrandsPage({
   searchParams,
}: Readonly<{
   searchParams?: Promise<BrandsSearchParams>
}> = {}) {
   const params = (await searchParams) ?? {}
   const query = parseBrandsQuery(params)
   const [t, commonT] = await Promise.all([
      getTranslations('adminBrands'),
      getTranslations('common'),
   ])
   const where = buildBrandWhere(query)

   const [
      totalBrands,
      brandsWithProducts,
      totalProducts,
      filteredCount,
      brands,
   ] = await Promise.all([
      prisma.brand.count(),
      prisma.brand.count({ where: { products: { some: {} } } }),
      /* brandId is required, so every product belongs to exactly one brand. */
      prisma.product.count(),
      prisma.brand.count({ where }),
      prisma.brand.findMany({
         where,
         select: {
            id: true,
            title: true,
            _count: { select: { products: true } },
         },
         skip: (query.page - 1) * BRANDS_PAGE_SIZE,
         take: BRANDS_PAGE_SIZE,
         orderBy: getBrandOrderBy(query.sort),
      }),
   ])

   const totalPages = Math.max(1, Math.ceil(filteredCount / BRANDS_PAGE_SIZE))
   const brandsWithoutProducts = totalBrands - brandsWithProducts
   const nf = new Intl.NumberFormat('fa-IR')
   const formattedBrands: BrandColumn[] = brands.map((brand) => ({
      id: brand.id,
      title: brand.title,
      products: brand._count.products,
   }))

   return (
      <div className="space-y-4 py-5 sm:py-6">
         <AdminPageHeader
            title={t('pageTitle', { count: nf.format(filteredCount) })}
            description={t('pageDescription')}
            actions={
               <Button type="button" asChild>
                  <Link href="/admin/brands/new">
                     <PlusIcon className="me-2 h-4 w-4" aria-hidden="true" />
                     {t('addNew')}
                  </Link>
               </Button>
            }
         />

         <AdminStats
            items={[
               {
                  id: 'total',
                  label: t('statsTotal'),
                  value: nf.format(totalBrands),
                  icon: TagIcon,
               },
               {
                  id: 'with-products',
                  label: t('statsWithProducts'),
                  value: nf.format(brandsWithProducts),
                  tone: 'success',
                  icon: PackageCheckIcon,
               },
               {
                  id: 'without-products',
                  label: t('statsWithoutProducts'),
                  value: nf.format(brandsWithoutProducts),
                  tone: brandsWithoutProducts > 0 ? 'warning' : 'default',
                  icon: PackageXIcon,
               },
               {
                  id: 'products',
                  label: t('statsProducts'),
                  value: nf.format(totalProducts),
                  icon: PackageIcon,
               },
            ]}
         />

         <BrandFilters />

         <BrandTable
            data={formattedBrands}
            hasActiveFilters={hasActiveBrandFilters(query)}
         />

         <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">
               {t('pageOf', {
                  page: nf.format(query.page),
                  totalPages: nf.format(totalPages),
               })}
            </span>
            <div className="flex gap-2">
               {query.page > 1 ? (
                  <Link
                     className="rounded-lg border border-border px-3 py-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                     href={buildBrandsPageUrl(params, query.page - 1)}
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
               {query.page < totalPages ? (
                  <Link
                     className="rounded-lg border border-border px-3 py-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                     href={buildBrandsPageUrl(params, query.page + 1)}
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

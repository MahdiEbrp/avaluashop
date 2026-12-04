import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { AdminStats } from '@/components/admin/shared/stats'
import { Button } from '@/components/admin/ui/button'
import {
   BANNERS_PAGE_SIZE,
   type BannerSearchParams,
   bannersPageUrl,
   buildBannerWhere,
   parseBannerQuery,
} from '@/lib/admin/banners'
import prisma from '@/lib/prisma'
import {
   CheckCircle2Icon,
   ImageIcon,
   LayersIcon,
   PlusIcon,
   XCircleIcon,
} from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import Link from 'next/link'

import { BannerFilters } from './components/filters'
import { BannersTable } from './components/table'

export const dynamic = 'force-dynamic'

export default async function BannersPage({
   searchParams,
}: Readonly<{ searchParams?: Promise<BannerSearchParams> }> = {}) {
   const params = (await searchParams) ?? {}
   const query = parseBannerQuery(params)
   const where = buildBannerWhere(query)
   const [t, commonT] = await Promise.all([
      getTranslations('adminBanners'),
      getTranslations('common'),
   ])
   const [total, active, linked, filtered, banners, order, categories] =
      await Promise.all([
         prisma.banner.count(),
         prisma.banner.count({ where: { isActive: true } }),
         prisma.banner.count({ where: { categories: { some: {} } } }),
         prisma.banner.count({ where }),
         prisma.banner.findMany({
            where,
            include: { categories: true },
            orderBy: [
               { sortOrder: 'asc' },
               { createdAt: 'asc' },
               { id: 'asc' },
            ],
            skip: (query.page - 1) * BANNERS_PAGE_SIZE,
            take: BANNERS_PAGE_SIZE,
         }),
         prisma.banner.findMany({
            select: { id: true, sortOrder: true },
            orderBy: [
               { sortOrder: 'asc' },
               { createdAt: 'asc' },
               { id: 'asc' },
            ],
         }),
         prisma.category.findMany({
            select: { id: true, title: true },
            orderBy: { title: 'asc' },
         }),
      ])
   const nf = new Intl.NumberFormat('fa-IR')
   const pages = Math.max(1, Math.ceil(filtered / BANNERS_PAGE_SIZE))
   const filtersActive = Boolean(query.q || query.status || query.category)
   return (
      <div className="space-y-4 py-5 sm:py-6">
         <AdminPageHeader
            title={t('pageTitle', { count: nf.format(filtered) })}
            description={t('pageDescription')}
            actions={
               <Button asChild>
                  <Link href="/admin/banners/new">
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
                  value: nf.format(total),
                  icon: ImageIcon,
               },
               {
                  id: 'active',
                  label: t('statsActive'),
                  value: nf.format(active),
                  tone: 'success',
                  icon: CheckCircle2Icon,
               },
               {
                  id: 'inactive',
                  label: t('statsInactive'),
                  value: nf.format(total - active),
                  icon: XCircleIcon,
               },
               {
                  id: 'linked',
                  label: t('statsLinked'),
                  value: nf.format(linked),
                  icon: LayersIcon,
               },
            ]}
         />
         <BannerFilters categories={categories} />
         <BannersTable
            banners={banners}
            order={order}
            hasActiveFilters={filtersActive}
         />
         <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">
               {t('pageOf', {
                  page: nf.format(query.page),
                  totalPages: nf.format(pages),
               })}
            </span>
            <div className="flex gap-2">
               {query.page > 1 ? (
                  <Link
                     className="rounded-lg border border-border px-3 py-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                     href={bannersPageUrl(params, query.page - 1)}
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
               {query.page < pages ? (
                  <Link
                     className="rounded-lg border border-border px-3 py-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                     href={bannersPageUrl(params, query.page + 1)}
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

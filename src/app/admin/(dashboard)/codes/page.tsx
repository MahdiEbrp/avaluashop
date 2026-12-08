import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { AdminStats } from '@/components/admin/shared/stats'
import { Button } from '@/components/admin/ui/button'
import {
   CODES_PAGE_SIZE,
   type CodesSearchParams,
   buildCodeWhere,
   buildCodesPageUrl,
   getCodeOrderBy,
   getCodeStatus,
   hasActiveCodesFilters,
   parseCodesQuery,
} from '@/lib/admin/codes'
import prisma from '@/lib/prisma'
import { format } from 'date-fns-jalali'
import {
   BadgePercentIcon,
   CalendarClockIcon,
   CheckCircle2Icon,
   PlusIcon,
   TagsIcon,
} from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import Link from 'next/link'

import { CodeFilters } from './components/filters'
import { type CodeColumn, CodesTable } from './components/table'

export const dynamic = 'force-dynamic'

export default async function DiscountCodesPage({
   searchParams,
}: Readonly<{
   searchParams?: Promise<CodesSearchParams>
}> = {}) {
   const params = (await searchParams) ?? {}
   const query = parseCodesQuery(params)
   const now = new Date()
   const [t, commonT] = await Promise.all([
      getTranslations('adminCodes'),
      getTranslations('common'),
   ])
   const where = buildCodeWhere(query, now)

   const [
      totalCodes,
      activeCodes,
      upcomingCodes,
      expiredCodes,
      filteredCount,
      codes,
   ] = await Promise.all([
      prisma.discountCode.count(),
      prisma.discountCode.count({
         where: {
            startDate: { lte: now },
            endDate: { gte: now },
            stock: { gt: 0 },
         },
      }),
      prisma.discountCode.count({ where: { startDate: { gt: now } } }),
      prisma.discountCode.count({ where: { endDate: { lt: now } } }),
      prisma.discountCode.count({ where }),
      prisma.discountCode.findMany({
         where,
         select: {
            id: true,
            code: true,
            description: true,
            percent: true,
            stock: true,
            minOrderAmount: true,
            maxUsesPerUser: true,
            startDate: true,
            endDate: true,
            _count: { select: { order: true } },
         },
         skip: (query.page - 1) * CODES_PAGE_SIZE,
         take: CODES_PAGE_SIZE,
         orderBy: getCodeOrderBy(query.sort),
      }),
   ])

   const totalPages = Math.max(1, Math.ceil(filteredCount / CODES_PAGE_SIZE))
   const nf = new Intl.NumberFormat('fa-IR')
   const formattedCodes: CodeColumn[] = codes.map((code) => ({
      id: code.id,
      code: code.code,
      description: code.description,
      percent: code.percent,
      stock: code.stock,
      minOrderAmount: code.minOrderAmount,
      maxUsesPerUser: code.maxUsesPerUser,
      validity: t('dateRange', {
         start: format(code.startDate, 'P'),
         end: format(code.endDate, 'P'),
      }),
      orders: code._count.order,
      status: getCodeStatus(code, now),
   }))

   return (
      <div className="space-y-4 py-5 sm:py-6">
         <AdminPageHeader
            title={t('pageTitle', { count: nf.format(filteredCount) })}
            description={t('pageDescription')}
            actions={
               <Button type="button" asChild>
                  <Link href="/admin/codes/new">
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
                  value: nf.format(totalCodes),
                  icon: TagsIcon,
               },
               {
                  id: 'active',
                  label: t('statsActive'),
                  value: nf.format(activeCodes),
                  tone: 'success',
                  icon: CheckCircle2Icon,
               },
               {
                  id: 'upcoming',
                  label: t('statsUpcoming'),
                  value: nf.format(upcomingCodes),
                  tone: 'warning',
                  icon: CalendarClockIcon,
               },
               {
                  id: 'expired',
                  label: t('statsExpired'),
                  value: nf.format(expiredCodes),
                  icon: BadgePercentIcon,
               },
            ]}
         />

         <CodeFilters />

         <CodesTable
            data={formattedCodes}
            hasActiveFilters={hasActiveCodesFilters(query)}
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
                     href={buildCodesPageUrl(params, query.page - 1)}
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
                     href={buildCodesPageUrl(params, query.page + 1)}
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

import {
   getDashboardKpis,
   getNeedsAttention,
   getRecentActivity,
   getRecentOrders,
   getRevenueOverview,
   getSetupStatus,
   getStoreCounters,
   getTopProducts,
} from '@/actions/get-admin-dashboard-overview'
import { NeedsAttention } from '@/components/admin/dashboard/needs-attention'
import { KpiRow } from '@/components/admin/dashboard/kpis'
import { RangeSelector } from '@/components/admin/dashboard/range-selector'
import { RecentActivity } from '@/components/admin/dashboard/recent-activity'
import { RecentOrders } from '@/components/admin/dashboard/recent-orders'
import { RevenueChartCard } from '@/components/admin/dashboard/revenue-chart-card'
import { SetupChecklist } from '@/components/admin/dashboard/setup-checklist'
import { StoreCounters } from '@/components/admin/dashboard/store-counters'
import { TopProducts } from '@/components/admin/dashboard/top-products'
import {
   greetingDateLabel,
   resolveDashboardRange,
   toIsoDate,
} from '@/lib/dashboard-range'
import { settle } from '@/lib/settle'
import { addDays } from 'date-fns-jalali'
import { getTranslations } from 'next-intl/server'

export const dynamic = 'force-dynamic'

interface DashboardPageProps {
   searchParams?: Promise<{
      range?: string
      from?: string
      to?: string
   }>
}

export default async function DashboardPage({
   searchParams,
}: Readonly<DashboardPageProps>) {
   const params = (await searchParams) ?? {}
   const range = resolveDashboardRange(params)
   const t = await getTranslations('adminDashboard')

   /* Every query is settled independently: one broken query surfaces as an
      inline card error, never as a broken page. */
   const setup = await settle(getSetupStatus())
   const isFreshStore = setup.ok && !setup.data.hasProducts

   const fromIso = range.key === 'custom' ? toIsoDate(range.from) : undefined
   const toIso =
      range.key === 'custom' ? toIsoDate(addDays(range.to, -1)) : undefined

   const attention = await settle(getNeedsAttention())

   if (isFreshStore) {
      const overview = await settle(getRevenueOverview(range))

      return (
         <div className="flex-col">
            <div className="flex-1 space-y-4 pt-4 sm:pt-6">
               {/* ۱) خوشامد + انتخاب بازه */}
               <header className="flex flex-wrap items-center justify-between gap-3">
                  <h1 className="text-2xl font-semibold tracking-normal">
                     {t('greeting', { date: greetingDateLabel() })}
                  </h1>
                  <RangeSelector
                     range={range.key}
                     from={fromIso}
                     to={toIso}
                  />
               </header>

               {/* ۲) نیازمند توجه */}
               <NeedsAttention result={attention} />

               {/* فروشگاه تازه: چک‌لیست راه‌اندازی به‌جای صفرهای بی‌روح */}
               <SetupChecklist result={setup} />
               <RevenueChartCard
                  result={overview}
                  bucketKind={range.bucketKind}
                  bucketCount={range.buckets.length}
               />
            </div>
         </div>
      )
   }

   const [overview, kpis, recentOrders, topProducts, activity, counters] =
      await Promise.all([
         settle(getRevenueOverview(range)),
         settle(getDashboardKpis(range)),
         settle(getRecentOrders(5)),
         settle(getTopProducts(range, 5)),
         settle(getRecentActivity(range, 6)),
         settle(getStoreCounters()),
      ])

   return (
      <div className="flex-col">
         <div className="flex-1 space-y-4 pt-4 sm:pt-6">
            {/* ۱) خوشامد + انتخاب بازه */}
            <header className="flex flex-wrap items-center justify-between gap-3">
               <h1 className="text-2xl font-semibold tracking-normal">
                  {t('greeting', { date: greetingDateLabel() })}
               </h1>
               <RangeSelector
                  range={range.key}
                  from={fromIso}
                  to={toIso}
               />
            </header>

            {/* ۲) نیازمند توجه */}
            <NeedsAttention result={attention} />

            {/* ۳) ردیف شاخص‌های کلیدی */}
            <KpiRow revenueResult={overview} kpisResult={kpis} />

            {/* ۴) نمودار اصلی درآمد */}
            <RevenueChartCard
               result={overview}
               bucketKind={range.bucketKind}
               bucketCount={range.buckets.length}
            />

            {/* ۵) سفارش‌های اخیر + پرفروش‌ترین‌ها */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
               <RecentOrders result={recentOrders} />
               <TopProducts result={topProducts} />
            </div>

            {/* ۶) فعالیت اخیر (اختیاری، در پایین صفحه) */}
            <RecentActivity result={activity} />

            {/* موجودی فروشگاه به‌عنوان نوار پایینی */}
            <StoreCounters result={counters} />
         </div>
      </div>
   )
}

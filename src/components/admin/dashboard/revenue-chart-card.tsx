import type { RevenueOverview } from '@/actions/get-admin-dashboard-overview'
import { DashboardCard } from '@/components/admin/dashboard/dashboard-card'
import { SectionError } from '@/components/admin/dashboard/section-error'
import {
   RevenueChart,
   type RevenueChartPoint,
} from '@/components/admin/dashboard/revenue-chart'
import type { DashboardRange } from '@/lib/dashboard-range'
import type { Settled } from '@/lib/settle'
import { useTranslations } from 'next-intl'

/** «روند درآمد» card: the selected window plus a faint previous-period line. */
export const RevenueChartCard = ({
   result,
   bucketKind,
   bucketCount,
}: Readonly<{
   result: Settled<RevenueOverview>
   bucketKind: DashboardRange['bucketKind']
   bucketCount: number
}>) => {
   const t = useTranslations('adminDashboard.chart')
   const tErrors = useTranslations('adminDashboard.errors')

   const points: RevenueChartPoint[] = result.ok ? result.data.points : []
   let xAxisInterval = 0
   if (bucketKind === 'hour') {
      xAxisInterval = 3
   } else if (bucketCount > 14) {
      xAxisInterval = 4
   }

   return (
      <DashboardCard title={t('title')} className="h-full">
         {result.ok ? (
            <RevenueChart
               points={points}
               currentLabel={t('currentPeriod')}
               previousLabel={t('previousPeriod')}
               emptyTitle={t('empty')}
               emptyDescription={t('emptyDesc')}
               xAxisInterval={xAxisInterval}
            />
         ) : (
            <SectionError
               title={tErrors('section')}
               retryLabel={tErrors('retry')}
            />
         )}
      </DashboardCard>
   )
}

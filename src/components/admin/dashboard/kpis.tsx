import type {
   DashboardKpis,
   RevenueOverview,
} from '@/actions/get-admin-dashboard-overview'
import { KpiCard } from '@/components/admin/kpi-card'
import { SectionError } from '@/components/admin/dashboard/section-error'
import { RevenueKpiCard } from '@/components/admin/dashboard/revenue-kpi-card'
import type { Settled } from '@/lib/settle'
import { formatter } from '@/lib/utils'
import { toFaDigits } from '@/lib/dashboard-range'
import { CreditCard, Receipt, UserPlus } from 'lucide-react'
import { useTranslations } from 'next-intl'

const toFaInt = (value: number) => toFaDigits(Math.round(value))

/**
 * One wide revenue tile (delta vs the previous window, inline sparkline) plus
 * the three range-aware small KPI tiles. Each failed query degrades to an
 * inline error, never a page crash.
 */
export const KpiRow = ({
   revenueResult,
   kpisResult,
}: Readonly<{
   revenueResult: Settled<RevenueOverview>
   kpisResult: Settled<DashboardKpis>
}>) => {
   const t = useTranslations('adminDashboard.kpis')
   const tErrors = useTranslations('adminDashboard.errors')
   const tPrev = useTranslations('adminDashboard')

   let revenueValue: number | null = null
   if (kpisResult.ok) {
      revenueValue = kpisResult.data.revenue.value
   } else if (revenueResult.ok) {
      revenueValue = revenueResult.data.currentTotal
   }
   const revenueDelta = kpisResult.ok
      ? kpisResult.data.revenue.deltaPct
      : null

   if (revenueValue === null) {
      return (
         <div className="rounded-md border border-border bg-card p-6">
            <SectionError
               title={tErrors('section')}
               retryLabel={tErrors('retry')}
            />
         </div>
      )
   }

   return (
      <div
         data-testid="kpi-row"
         className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5"
      >
         <RevenueKpiCard
            href="/admin/payments"
            icon="Wallet"
            label={t('revenue')}
            value={formatter.format(revenueValue)}
            deltaPct={revenueDelta}
            deltaLabel={tPrev('prevPeriod')}
            sparkline={
               revenueResult.ok
                  ? revenueResult.data.points.map((point) => ({
                       label: point.label,
                       current: point.current,
                    }))
                  : undefined
            }
         />
         {kpisResult.ok ? (
            <>
               <KpiCard
                  href="/admin/orders"
                  icon={Receipt}
                  label={t('paidOrders')}
                  value={toFaInt(kpisResult.data.paidOrders.value)}
                  deltaPct={kpisResult.data.paidOrders.deltaPct}
                  deltaLabel={tPrev('prevPeriod')}
               />
               <KpiCard
                  href="/admin/payments"
                  icon={CreditCard}
                  label={t('successfulPayments')}
                  value={toFaInt(kpisResult.data.successfulPayments.value)}
                  deltaPct={kpisResult.data.successfulPayments.deltaPct}
                  deltaLabel={tPrev('prevPeriod')}
               />
               {/* The last of three 1-wide tiles spans both columns on the
                   narrow layout, where three would otherwise leave one cell
                   empty beside it. `lg:` restores the single-column span
                   because five tracks fit there. */}
               <KpiCard
                  className="col-span-2 lg:col-span-1"
                  href="/admin/users"
                  icon={UserPlus}
                  label={t('newCustomers')}
                  value={toFaInt(kpisResult.data.newCustomers.value)}
                  deltaPct={kpisResult.data.newCustomers.deltaPct}
                  deltaLabel={tPrev('prevPeriod')}
               />
            </>
         ) : (
            <div className="col-span-2 rounded-md border border-border bg-card p-4">
               <SectionError
                  title={tErrors('section')}
                  retryLabel={tErrors('retry')}
               />
            </div>
         )}
      </div>
   )
}

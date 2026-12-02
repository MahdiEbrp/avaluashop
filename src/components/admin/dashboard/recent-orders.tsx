import type { RecentOrder } from '@/actions/get-admin-dashboard-overview'
import { DashboardCard } from '@/components/admin/dashboard/dashboard-card'
import { RecentOrdersTable } from '@/components/admin/dashboard/recent-orders-table'
import { SectionError } from '@/components/admin/dashboard/section-error'
import type { Settled } from '@/lib/settle'
import { Receipt } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

/** «سفارش‌های اخیر»: the five latest orders; each row opens the order. */
export const RecentOrders = ({
   result,
}: Readonly<{ result: Settled<RecentOrder[]> }>) => {
   const t = useTranslations('adminDashboard.orders')
   const tErrors = useTranslations('adminDashboard.errors')

   let body: ReactNode
   if (!result.ok) {
      body = (
         <SectionError
            title={tErrors('section')}
            retryLabel={tErrors('retry')}
         />
      )
   } else if (result.data.length === 0) {
      body = (
         <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
            <Receipt
               className="h-7 w-7 text-muted-foreground/50"
               aria-hidden
            />
            <p className="text-sm font-semibold">{t('empty')}</p>
            <p className="max-w-64 text-xs leading-6 text-muted-foreground">
               {t('emptyDesc')}
            </p>
         </div>
      )
   } else {
      body = <RecentOrdersTable orders={result.data} />
   }

   return (
      <DashboardCard
         title={t('title')}
         viewAll={{ label: t('viewAll'), href: '/admin/orders' }}
         className="lg:col-span-3"
      >
         {body}
      </DashboardCard>
   )
}

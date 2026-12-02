import type { ActivityItem } from '@/actions/get-admin-dashboard-overview'
import { DashboardCard } from '@/components/admin/dashboard/dashboard-card'
import { SectionError } from '@/components/admin/dashboard/section-error'
import { toFaDigits } from '@/lib/dashboard-range'
import type { Settled } from '@/lib/settle'
import { formatDistanceToNow } from 'date-fns-jalali'
import { faIR } from 'date-fns-jalali/locale'
import {
   Activity,
   CircleX,
   ShoppingCart,
   UserPlus,
   type LucideIcon,
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

const ACTIVITY_ICONS: Record<ActivityItem['kind'], LucideIcon> = {
   order: ShoppingCart,
   customer: UserPlus,
   failedPayment: CircleX,
}

/** «فعالیت اخیر»: a short derived timeline for the selected window. */
export const RecentActivity = ({
   result,
}: Readonly<{ result: Settled<ActivityItem[]> }>) => {
   const t = useTranslations('adminDashboard.activity')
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
         <div className="flex flex-col items-center justify-center gap-2 py-6 text-center">
            <Activity
               className="h-6 w-6 text-muted-foreground/50"
               aria-hidden
            />
            <p className="text-xs text-muted-foreground">{t('empty')}</p>
         </div>
      )
   } else {
      body = (
         <ol className="grid gap-3 sm:grid-cols-2">
            {result.data.map((item) => {
               const Icon = ACTIVITY_ICONS[item.kind]
               let text: string
               if (item.kind === 'order') {
                  text = t('order', { number: toFaDigits(item.reference) })
               } else if (item.kind === 'customer') {
                  text = t('customer', { name: item.reference })
               } else {
                  text = t('failedPayment', {
                     number: toFaDigits(item.reference),
                  })
               }
               return (
                        <li key={item.id} className="flex items-start gap-3">
                           <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
                              <Icon className="h-4 w-4" aria-hidden />
                           </span>
                           <span className="min-w-0">
                              <span className="block truncate text-sm">
                                 {text}
                              </span>
                              <span className="mt-0.5 block text-xs text-muted-foreground">
                                 {formatDistanceToNow(item.at, {
                                    addSuffix: true,
                                    locale: faIR,
                                 })}
                              </span>
                           </span>
                        </li>
               )
            })}
         </ol>
      )
   }

   return (
      <DashboardCard title={t('title')}>
         {body}
      </DashboardCard>
   )
}

import type { AttentionCounts } from '@/actions/get-admin-dashboard-overview'
import { SectionError } from '@/components/admin/dashboard/section-error'
import type { Settled } from '@/lib/settle'
import { toFaDigits } from '@/lib/dashboard-range'
import {
   CheckCircle2,
   CircleAlert,
   Hourglass,
   Package,
   Truck,
   type LucideIcon,
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'

interface AttentionChip {
   key: string
   count: number
   label: string
   href: string
   icon: LucideIcon
}

/**
 * The one thing a calm dashboard should shout: what needs the admin's
 * attention right now. Only chips with something in them render; otherwise a
 * quiet «all clear» line.
 */
export const NeedsAttention = ({
   result,
}: Readonly<{ result: Settled<AttentionCounts> }>) => {
   const t = useTranslations('adminDashboard.attention')
   const tErrors = useTranslations('adminDashboard.errors')

   if (!result.ok) {
      return (
         <div className="rounded-md border border-border bg-card px-4 py-2.5">
            <SectionError
               title={tErrors('section')}
               retryLabel={tErrors('retry')}
            />
         </div>
      )
   }

   const counts = result.data
   const chips: AttentionChip[] = [
      {
         key: 'pending',
         count: counts.pendingProcessing,
         label: t('pendingProcessing'),
         href: '/admin/orders',
         icon: Hourglass,
      },
      {
         key: 'delayed',
         count: counts.delayedShipments,
         label: t('delayedShipments'),
         href: '/admin/orders',
         icon: Truck,
      },
      {
         key: 'failed-payments',
         count: counts.failedPayments,
         label: t('failedPayments'),
         href: '/admin/payments',
         icon: CircleAlert,
      },
      {
         key: 'low-stock',
         count: counts.lowStockProducts,
         label: t('lowStock'),
         href: '/admin/products',
         icon: Package,
      },
   ].filter((chip) => chip.count > 0)

   return (
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card px-4 py-2.5">
         <span className="text-xs font-semibold text-muted-foreground">
            {t('title')}
         </span>
         {chips.length === 0 ? (
            <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
               <CheckCircle2
                  className="h-4 w-4 text-muted-foreground"
                  aria-hidden
               />
               {t('allClear')}
            </span>
         ) : (
            chips.map(({ key, count, label, href, icon: Icon }) => (
               <Link
                  key={key}
                  href={href}
                  className="inline-flex h-9 items-center gap-2 rounded-full border border-border px-3 text-xs text-muted-foreground transition-all duration-150 hover:border-foreground/30 hover:text-foreground"
               >
                  <Icon className="h-4 w-4" aria-hidden />
                  <span className="font-semibold tabular-nums text-foreground">
                     {toFaDigits(count)}
                  </span>
                  {label}
               </Link>
            ))
         )}
      </div>
   )
}

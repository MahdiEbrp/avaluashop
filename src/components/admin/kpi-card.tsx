import Link from 'next/link'
import type { LucideIcon } from 'lucide-react'

import { DeltaBadge } from '@/components/admin/kpi-delta-badge'

export interface KpiCardProps {
   href: string
   icon: LucideIcon
   label: string
   value: string
   sub?: string
   /** `null` hides the trend badge entirely (no fake "+100%" on empty baselines). */
   deltaPct: number | null
   deltaLabel?: string
}

/**
 * Premium KPI tile: neutral icon, tabular-nums metric, optional trend badge.
 * The whole card is a single link target.
 */
export const KpiCard = ({
   href,
   icon: Icon,
   label,
   value,
   sub,
   deltaPct,
   deltaLabel,
}: Readonly<KpiCardProps>) => {
   return (
      <Link
         href={href}
         className="animate-card-in group flex h-full flex-col rounded-md border border-border bg-card p-4 transition-all duration-200 hover:border-foreground/20 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
         <div className="flex items-center justify-between gap-2">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
               <Icon className="h-5 w-5" aria-hidden />
            </span>
            {deltaPct === null ? null : (
               <DeltaBadge deltaPct={deltaPct} deltaLabel={deltaLabel} />
            )}
         </div>
         <p className="mt-3 text-xs font-medium text-muted-foreground">
            {label}
         </p>
         <p className="mt-1 break-words text-3xl font-semibold leading-9 tracking-tight tabular-nums">
            {value}
         </p>
         {sub ? (
            <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
         ) : null}
      </Link>
   )
}

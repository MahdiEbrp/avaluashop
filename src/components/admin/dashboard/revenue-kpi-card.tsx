'use client'

import { DeltaBadge } from '@/components/admin/kpi-delta-badge'
import type { LucideIcon } from 'lucide-react'
import Link from 'next/link'
import {
   Area,
   AreaChart,
   ResponsiveContainer,
   YAxis,
} from 'recharts'

export interface SparklinePoint {
   label: string
   current: number
}

/**
 * The one wide KPI tile: revenue with its delta and an inline sparkline.
 * Brand pink stays reserved for this chart and the primary chart below.
 */
export const RevenueKpiCard = ({
   href,
   icon: Icon,
   label,
   value,
   deltaPct,
   deltaLabel,
   sparkline,
}: Readonly<{
   href: string
   icon: LucideIcon
   label: string
   value: string
   deltaPct: number | null
   deltaLabel?: string
   sparkline?: SparklinePoint[]
}>) => {
   return (
      <Link
         href={href}
         className="animate-card-in group col-span-2 flex h-full flex-col justify-between rounded-md border border-border bg-card p-4 transition-all duration-200 hover:border-foreground/20 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
         <div className="flex items-center justify-between gap-2">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
               <Icon className="h-5 w-5" aria-hidden />
            </span>
            {deltaPct === null ? null : (
               <DeltaBadge deltaPct={deltaPct} deltaLabel={deltaLabel} />
            )}
         </div>
         <div className="mt-3 flex items-end justify-between gap-4">
            <span className="min-w-0">
               <span className="block text-xs font-medium text-muted-foreground">
                  {label}
               </span>
               <span className="mt-1 block break-words text-3xl font-semibold leading-9 tracking-normal tabular-nums">
                  {value}
               </span>
            </span>
            {sparkline && sparkline.length > 0 ? (
               <span
                  aria-hidden
                  className="h-16 w-24 shrink-0 sm:w-36"
               >
                  <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                     data={sparkline}
                     margin={{ top: 4, right: 0, left: 0, bottom: 0 }}
                  >
                     <YAxis hide domain={[0, 'auto']} />
                     <Area
                        type="monotone"
                        dataKey="current"
                        stroke="hsl(var(--primary))"
                        strokeWidth={2}
                        fill="hsl(var(--primary))"
                        fillOpacity={0.15}
                        dot={false}
                        isAnimationActive={false}
                     />
                  </AreaChart>
                  </ResponsiveContainer>
               </span>
            ) : null}
         </div>
      </Link>
   )
}

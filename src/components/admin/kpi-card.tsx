import Link from 'next/link'
import { ArrowUpLeft, type LucideIcon } from 'lucide-react'

import { DeltaBadge } from '@/components/admin/kpi-delta-badge'
import { cn } from '@/lib/utils'

export interface KpiCardProps {
   href: string
   icon: LucideIcon
   label: string
   value: string
   sub?: string
   /** `null` hides the trend badge entirely (no fake "+100%" on empty baselines). */
   deltaPct: number | null
   deltaLabel?: string
   /** Seven-day series for the sparkline. Omitted when there is no history. */
   spark?: number[]
   /** Layout classes for the tile itself, e.g. a column span. */
   className?: string
}

/**
 * A KPI tile that says it is clickable.
 *
 * It was a card with no affordance: nothing moved, no arrow, no cursor change
 * beyond the default link pointer — so it read as a panel of numbers, not as a
 * way into the list behind them. The arrow appears on hover at the inline-end
 * corner, the card rises 1px and takes the larger shadow.
 */
export function KpiCard({
   href,
   icon: Icon,
   label,
   value,
   sub,
   deltaPct,
   deltaLabel,
   spark,
   className,
}: Readonly<KpiCardProps>) {
   return (
      <Link
         data-kpi
         href={href}
         className={cn(
            'group border-border bg-card shadow-card hover:shadow-card-hover relative flex h-full flex-col gap-3 rounded-lg border p-5 transition-all hover:-translate-y-px',
            className
         )}
      >
         <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
               <span className="bg-secondary text-muted-foreground grid size-8 shrink-0 place-items-center rounded-sm">
                  <Icon className="size-4" aria-hidden />
               </span>
               <p className="text-muted-foreground text-xs font-medium">{label}</p>
            </div>
            <ArrowUpLeft
               aria-hidden
               className="text-muted-foreground size-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
            />
         </div>

         <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
               <p className="text-2xl font-semibold break-words tabular-nums">
                  {value}
               </p>
               {sub ? (
                  <p className="text-muted-foreground mt-1 text-xs">{sub}</p>
               ) : null}
            </div>
            {spark && spark.length > 1 ? <Sparkline points={spark} /> : null}
         </div>

         {deltaPct === null ? null : (
            <div>
               <DeltaBadge deltaPct={deltaPct} deltaLabel={deltaLabel} />
            </div>
         )}
      </Link>
   )
}

/**
 * A 7-day sparkline. Decorative next to a number that already carries the
 * meaning, so it is `aria-hidden` and only 40px tall.
 */
function Sparkline({ points }: Readonly<{ points: number[] }>) {
   const width = 72
   const height = 28
   /* `max` is at least 1 and `min` at most 0, so the span is always positive:
      no divide-by-zero guard is needed for a flat series. */
   const max = Math.max(...points, 1)
   const min = Math.min(...points, 0)
   const span = max - min

   const path = points
      .map((value, index) => {
         const x = (index / (points.length - 1)) * width
         const y = height - ((value - min) / span) * height
         return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
      })
      .join(' ')

   return (
      <svg
         aria-hidden
         viewBox={`0 0 ${width} ${height}`}
         className="text-brand h-7 w-18 shrink-0"
         preserveAspectRatio="none"
      >
         <path
            d={path}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
         />
      </svg>
   )
}

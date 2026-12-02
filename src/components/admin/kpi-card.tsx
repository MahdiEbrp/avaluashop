import { cn } from '@/lib/utils'
import {
   ArrowLeft,
   Minus,
   TrendingDown,
   TrendingUp,
   type LucideIcon,
} from 'lucide-react'
import Link from 'next/link'

export type KpiTone =
   | 'blue'
   | 'violet'
   | 'emerald'
   | 'cyan'
   | 'amber'
   | 'orange'
   | 'rose'
   | 'slate'
   | 'indigo'
   | 'teal'

export interface KpiCardProps {
   icon: LucideIcon
   tone: KpiTone
   label: string
   value: string
   sub?: string
   deltaPct: number | null
   deltaLabel: string
   actionHref: string
   actionLabel: string
}

const TONES: Record<KpiTone, string> = {
   blue: 'bg-blue-500/10 text-blue-600',
   violet: 'bg-violet-500/10 text-violet-600',
   emerald: 'bg-emerald-500/10 text-emerald-600',
   cyan: 'bg-cyan-500/10 text-cyan-600',
   amber: 'bg-amber-500/10 text-amber-600',
   orange: 'bg-orange-500/10 text-orange-600',
   rose: 'bg-rose-500/10 text-rose-600',
   slate: 'bg-slate-500/10 text-slate-600',
   indigo: 'bg-indigo-500/10 text-indigo-600',
   teal: 'bg-teal-500/10 text-teal-600',
}

const DELTA_STYLES = {
   up: 'bg-emerald-500/10 text-emerald-600',
   down: 'bg-rose-500/10 text-rose-600',
   flat: 'bg-slate-500/10 text-slate-500',
} as const

const fa = (value: number) => new Intl.NumberFormat('fa-IR').format(value)

export const KpiCard = ({
   icon: Icon,
   tone,
   label,
   value,
   sub,
   deltaPct,
   deltaLabel,
   actionHref,
   actionLabel,
}: KpiCardProps) => {
   let delta: { className: string; Icon: typeof Minus; text: string }
   if (deltaPct === null) {
      delta = { className: DELTA_STYLES.flat, Icon: Minus, text: '—' }
   } else if (deltaPct > 0) {
      delta = {
         className: DELTA_STYLES.up,
         Icon: TrendingUp,
         text: `+${fa(deltaPct)}٪`,
      }
   } else if (deltaPct < 0) {
      delta = {
         className: DELTA_STYLES.down,
         Icon: TrendingDown,
         text: `-${fa(Math.abs(deltaPct))}٪`,
      }
   } else {
      delta = { className: DELTA_STYLES.flat, Icon: Minus, text: '۰٪' }
   }
   const DeltaIcon = delta.Icon

   return (
      <div className="kpi-card flex h-full flex-col rounded-2xl border border-border bg-card p-4 text-card-foreground">
         <div className="flex items-start justify-between gap-3">
            <span
               className={cn(
                  'grid h-11 w-11 place-items-center rounded-xl',
                  TONES[tone]
               )}
            >
               <Icon className="h-6 w-6" aria-hidden />
            </span>
            <span
               className={cn(
                  'inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold tabular-nums',
                  delta.className
               )}
               title={deltaLabel}
            >
               <DeltaIcon className="h-3.5 w-3.5" aria-hidden />
               {delta.text}
            </span>
         </div>
         <p className="mt-4 text-sm font-medium text-muted-foreground">
            {label}
         </p>
         <p className="mt-1 break-words text-2xl font-extrabold leading-8 tracking-tight tabular-nums">
            {value}
         </p>
         {sub ? (
            <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
         ) : null}
         <div className="mt-auto pt-3">
            <div className="border-t border-border/70 pt-3">
               <Link
                  href={actionHref}
                  className="group inline-flex items-center gap-1.5 text-xs font-semibold text-primary transition-all hover:gap-2.5"
               >
                  {actionLabel}
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
               </Link>
            </div>
         </div>
      </div>
   )
}

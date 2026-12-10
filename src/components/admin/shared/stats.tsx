import { cn } from '@/lib/utils'
import type { LucideIcon } from 'lucide-react'

export interface AdminStatItem {
   id: string
   label: string
   value: string | number
   /** Accents the value and its icon chip; defaults to the foreground tone. */
   tone?: 'default' | 'success' | 'warning' | 'danger'
   /** Optional decorative icon rendered in a soft tinted chip. */
   icon?: LucideIcon
}

/*
 * Semantic colours come from the design tokens, like `badge.tsx` and
 * `segment-tabs.tsx` already do. The literal `emerald`/`amber`/`red` scales
 * were a second palette: the same «warning» was three different ambers across
 * the admin, and none of them followed a theme change.
 */
const toneClasses: Record<NonNullable<AdminStatItem['tone']>, string> = {
   default: 'text-foreground',
   success: 'text-tone-success-text',
   warning: 'text-tone-warning-text',
   danger: 'text-tone-danger-text',
}

const chipToneClasses: Record<NonNullable<AdminStatItem['tone']>, string> = {
   default: 'bg-secondary text-secondary-foreground',
   success: 'bg-tone-success/12 text-tone-success-text',
   warning: 'bg-tone-warning/12 text-tone-warning-text',
   danger: 'bg-tone-danger/12 text-tone-danger-text',
}

/**
 * Responsive strip of compact KPI cards used above admin list pages.
 * Low height (≈72px), quiet hairline border, oversized tabular numerals —
 * the number is the message, the chrome stays out of the way.
 */
export function AdminStats({ items }: Readonly<{ items: AdminStatItem[] }>) {
   return (
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
         {items.map((item) => {
            const tone = item.tone ?? 'default'
            const Icon = item.icon

            return (
               <div
                  key={item.id}
                  className="flex items-center gap-3 rounded-xl border border-border bg-card px-3.5 py-3"
               >
                  {Icon ? (
                     <span
                        className={cn(
                           'grid h-10 w-10 shrink-0 place-items-center rounded-lg',
                           chipToneClasses[tone]
                        )}
                     >
                        <Icon className="h-5 w-5" aria-hidden="true" />
                     </span>
                  ) : null}
                  <span className="min-w-0 flex-1">
                     <dt className="text-2xs leading-4 font-medium text-muted-foreground">
                        {item.label}
                     </dt>
                     {/* The revenue total is a seven-digit number of تومان, and
                        at `text-2xl` it is wider than a half-width card on a
                        390px screen. Left unconstrained it spilled past the
                        card's padding and was clipped by the viewport — the
                        figure lost its leading digits, which reads as a smaller
                        number. Breaking is the honest answer: a wrapped total is
                        still the total. */}
                     <dd
                        className={cn(
                           'mt-0.5 text-2xl leading-7 font-extrabold tracking-normal tabular-nums',
                           'wrap-anywhere',
                           toneClasses[tone]
                        )}
                     >
                        {item.value}
                     </dd>
                  </span>
               </div>
            )
         })}
      </dl>
   )
}

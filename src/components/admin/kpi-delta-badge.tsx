/**
 * Compact delta badge shared by the dashboard KPI cards. Colours are semantic
 * only: green for a positive trend, red for negative, neutral otherwise.
 */
import { cn } from '@/lib/utils'
import { Minus, TrendingDown, TrendingUp } from 'lucide-react'

const fa = (value: number) => new Intl.NumberFormat('fa-IR').format(value)

const STYLE_BY_DIRECTION = {
   up: 'bg-success/10 text-success',
   down: 'bg-destructive/10 text-destructive',
   flat: 'bg-muted text-muted-foreground',
} as const

export const DeltaBadge = ({
   deltaPct,
   deltaLabel,
   className,
}: Readonly<{
   deltaPct: number
   deltaLabel?: string
   className?: string
}>) => {
   let direction: keyof typeof STYLE_BY_DIRECTION = 'flat'
   let Icon = Minus
   let text = '۰٪'

   if (deltaPct > 0) {
      direction = 'up'
      Icon = TrendingUp
      text = `+${fa(deltaPct)}٪`
   } else if (deltaPct < 0) {
      direction = 'down'
      Icon = TrendingDown
      text = `-${fa(Math.abs(deltaPct))}٪`
   }

   return (
      <span
         title={deltaLabel}
         className={cn(
            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums',
            STYLE_BY_DIRECTION[direction],
            className
         )}
      >
         <Icon className="h-3.5 w-3.5" aria-hidden />
         {text}
      </span>
   )
}

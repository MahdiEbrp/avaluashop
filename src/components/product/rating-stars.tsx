import type { CSSProperties } from 'react'
import { cn } from '@/lib/utils'
import { StarIcon } from 'lucide-react'

const faDigits = new Intl.NumberFormat('fa-IR', {
   useGrouping: false,
   minimumFractionDigits: 1,
   maximumFractionDigits: 1,
})
const faCount = new Intl.NumberFormat('fa-IR')

/**
 * Five-star rating with fractional fill. The fill layer is absolutely clipped
 * to `average/5`, so 4.3 renders as four full stars and a 30%-filled fifth.
 */
export function RatingStars({
   average,
   count,
   size = 'md',
   className,
}: Readonly<{
   /** 0–5. Non-finite/overflowing values are clamped. */
   average: number
   /** When given, renders «(count)» next to the number. */
   count?: number
   size?: 'sm' | 'md'
   className?: string
}>) {
   const safeAverage = Number.isFinite(average)
      ? Math.min(5, Math.max(0, average))
      : 0
   const fillPercent = (safeAverage / 5) * 100
   const star = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'

   return (
      <span
         className={cn('inline-flex items-center gap-1', className)}
         role="img"
         aria-label={`امتیاز ${faDigits.format(safeAverage)} از ۵`}
      >
         <span className="relative inline-flex">
            <span className="flex gap-0.5 text-warning/60">
               {Array.from({ length: 5 }, (_, index) => (
                  <StarIcon
                     key={index}
                     aria-hidden="true"
                     className={cn(star, 'fill-warning/20 text-warning/60')}
                     strokeWidth={1.5}
                  />
               ))}
            </span>
            <span
               aria-hidden="true"
               className="absolute inset-y-0 start-0 w-(--fill) overflow-hidden"
               style={{ '--fill': `${fillPercent}%` } as CSSProperties}
            >
               <span className="flex gap-0.5 text-warning">
                  {Array.from({ length: 5 }, (_, index) => (
                     <StarIcon
                        key={index}
                        className={cn(star, 'fill-warning text-warning')}
                        strokeWidth={1.5}
                     />
                  ))}
               </span>
            </span>
         </span>
         <span className="text-xs font-semibold tabular-nums text-warning-foreground">
            {faDigits.format(safeAverage)}
         </span>
         {typeof count === 'number' ? (
            <span className="text-2xs tabular-nums text-muted-foreground">
               ({faCount.format(count)})
            </span>
         ) : null}
      </span>
   )
}

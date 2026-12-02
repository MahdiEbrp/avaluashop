import { formatter } from '@/lib/utils'

export interface ChartTooltipEntry {
   dataKey?: string | number
   name?: string | number
   value?: number | string
}

/**
 * Tooltip for the revenue chart: Jalali bucket label on top, one line per
 * series with the amount in Toman.
 */
export const ChartTooltip = ({
   active,
   payload,
   label,
}: Readonly<{
   active?: boolean
   payload?: ChartTooltipEntry[]
   label?: string
}>) => {
   if (!active || !payload || payload.length === 0) return null

   return (
      <div className="rounded-md border border-border bg-popover p-2.5 text-xs shadow-sm">
         <p className="mb-1.5 font-semibold">{label}</p>
         <div className="space-y-1">
            {payload.map((entry) => (
               <p
                  key={String(entry.dataKey)}
                  className="flex items-center gap-2 whitespace-nowrap text-muted-foreground"
               >
                  {entry.name}:
                  <span className="font-semibold tabular-nums text-foreground">
                     {formatter.format(Math.round(Number(entry.value ?? 0)))}
                  </span>
               </p>
            ))}
         </div>
      </div>
   )
}

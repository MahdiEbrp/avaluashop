'use client'

import { ShoppingBag } from 'lucide-react'
import {
   Area,
   AreaChart,
   CartesianGrid,
   ResponsiveContainer,
   Tooltip,
   XAxis,
   YAxis,
} from 'recharts'

import { ChartTooltip } from '@/components/admin/dashboard/chart-tooltip'
import { formatter } from '@/lib/utils'

/**
 * A Y-axis tick: ۲٬۵۰۰٬۰۰۰ becomes «۲٫۵ میلیون».
 *
 * Exported so it can be tested directly. Recharts renders nothing under jsdom
 * — `ResponsiveContainer` measures zero — so a tick only ever exists in a real
 * browser, and the guard in `rtl-classes.test.ts` can therefore only check that
 * the axis is wired to this function, not that the function is right.
 *
 * Module level, not inline: Recharts calls the formatter once per tick per
 * render, and a fresh closure each time makes the axis remount.
 */
export const compactTick = (value: number) => formatter.compact(value)

export interface RevenueChartPoint {
   label: string
   current: number
   previous: number
}

/**
 * Main revenue chart: the selected window as a filled brand-pink area, the
 * previous window as a faint dashed line. Fully empty data renders a friendly
 * «first sale» state instead of bare axes.
 */
export const RevenueChart = ({
   points,
   currentLabel,
   previousLabel,
   emptyTitle,
   emptyDescription,
   xAxisInterval,
}: Readonly<{
   points: RevenueChartPoint[]
   currentLabel: string
   previousLabel: string
   emptyTitle: string
   emptyDescription: string
   xAxisInterval: number
}>) => {
   const isEmpty =
      points.every((point) => point.current === 0) &&
      points.every((point) => point.previous === 0)

   if (isEmpty) {
      return (
         <div className="flex h-56 flex-col items-center justify-center gap-2 text-center">
            <ShoppingBag
               className="h-8 w-8 text-muted-foreground/50"
               aria-hidden
            />
            <p className="text-sm font-semibold">{emptyTitle}</p>
            <p className="max-w-60 text-xs leading-6 text-muted-foreground">
               {emptyDescription}
            </p>
         </div>
      )
   }

   return (
      <div>
         <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
               <span
                  aria-hidden
                  className="h-2.5 w-2.5 rounded-full bg-primary"
               />
               {currentLabel}
            </span>
            <span className="inline-flex items-center gap-1.5">
               <span
                  aria-hidden
                  className="h-0.5 w-4 border-t-2 border-dashed border-muted-foreground/60"
               />
               {previousLabel}
            </span>
         </div>
         <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
               <AreaChart
                  data={points}
                  margin={{ top: 8, right: 0, left: 0, bottom: 0 }}
               >
                  <CartesianGrid
                     vertical={false}
                     stroke="hsl(var(--border))"
                     strokeDasharray="3 3"
                  />
                  <XAxis
                     dataKey="label"
                     tickLine={false}
                     axisLine={false}
                     tick={{
                        fontSize: 12,
                        fill: 'hsl(var(--muted-foreground))',
                     }}
                     interval={xAxisInterval}
                     minTickGap={24}
                  />
                  {/* The axis used to be `hide`. With money on the vertical
                      axis that meant the reader had to open a tooltip to know
                      whether a peak was ۲۰۰ هزار or ۲۰ میلیون — the shape of
                      the line said «up» and nothing else. Ticks are compact
                      («۲٫۵ میلیون») so they fit the 64px gutter. */}
                  <YAxis
                     domain={[0, 'auto']}
                     width={64}
                     tickLine={false}
                     axisLine={false}
                     tick={{
                        fontSize: 12,
                        fill: 'hsl(var(--muted-foreground))',
                     }}
                     tickFormatter={compactTick}
                  />
                  <Tooltip
                     content={<ChartTooltip />}
                     cursor={{ stroke: 'hsl(var(--border))' }}
                  />
                  <Area
                     type="monotone"
                     dataKey="previous"
                     name={previousLabel}
                     stroke="hsl(var(--muted-foreground))"
                     strokeOpacity={0.55}
                     strokeWidth={1.5}
                     strokeDasharray="5 4"
                     fill="transparent"
                     dot={false}
                     activeDot={false}
                  />
                  <Area
                     type="monotone"
                     dataKey="current"
                     name={currentLabel}
                     stroke="hsl(var(--primary))"
                     strokeWidth={2.25}
                     fill="hsl(var(--primary))"
                     fillOpacity={0.12}
                     dot={false}
                     activeDot={{ r: 3.5, strokeWidth: 0 }}
                  />
               </AreaChart>
            </ResponsiveContainer>
         </div>
      </div>
   )
}

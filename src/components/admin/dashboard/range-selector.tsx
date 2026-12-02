'use client'

import { Button } from '@/components/admin/ui/button'
import { JalaliRangeCalendar } from '@/components/admin/dashboard/jalali-range-calendar'
import {
   Popover,
   PopoverContent,
   PopoverTrigger,
} from '@/components/ui/popover'
import type { RangeKey } from '@/lib/dashboard-range'
import { cn } from '@/lib/utils'
import { CalendarDays, Check, ChevronDown } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

const PRESETS: RangeKey[] = ['today', '7d', '30d']

/**
 * Period picker for the dashboard: «امروز», «۷ روز اخیر», «۳۰ روز اخیر» or a
 * custom Jalali range. Selecting a preset navigates to `/admin?range=…`; the
 * server re-renders every card, table and chart from the same URL.
 */
export const RangeSelector = ({
   range,
   from,
   to,
   customLabel,
}: Readonly<{
   range: RangeKey
   /** Gregorian ISO bounds for the calendar prefill, only for `custom`. */
   from?: string
   to?: string
   /** Preformatted «۱۰ آبان – ۱۵ آبان» label for a custom range. */
   customLabel?: string
}>) => {
   const t = useTranslations('adminDashboard.range')
   const router = useRouter()
   const [open, setOpen] = useState(false)
   const [customOpen, setCustomOpen] = useState(range === 'custom')

   const label =
      range === 'custom' && customLabel ? customLabel : t(range)

   const go = (href: string) => {
      setOpen(false)
      router.push(href)
   }

   return (
      <Popover
         open={open}
         onOpenChange={(nextOpen) => {
            setOpen(nextOpen)
         }}
      >
         <PopoverTrigger asChild>
            <Button
               variant="outline"
               size="sm"
               className="gap-2 font-normal tabular-nums"
               aria-label={t('selectRange')}
            >
               <CalendarDays className="h-4 w-4 text-muted-foreground" aria-hidden />
               <span className="hidden min-[420px]:inline">{label}</span>
               <ChevronDown
                  className="h-4 w-4 text-muted-foreground"
                  aria-hidden
               />
            </Button>
         </PopoverTrigger>
         <PopoverContent align="end" className="w-auto p-2">
            <div role="menu" className="flex w-48 flex-col">
               {PRESETS.map((preset) => (
                  <button
                     key={preset}
                     type="button"
                     role="menuitemradio"
                     aria-checked={range === preset}
                     onClick={() => {
                        setCustomOpen(false)
                        go(`/admin?range=${preset}`)
                     }}
                     className={cn(
                        'flex h-10 items-center justify-between rounded-md px-3 text-sm transition-colors duration-150',
                        range === preset
                           ? 'bg-muted font-semibold text-foreground'
                           : 'text-foreground hover:bg-muted'
                     )}
                  >
                     {t(preset)}
                     {range === preset ? (
                        <Check className="h-4 w-4" aria-hidden />
                     ) : null}
                  </button>
               ))}
               <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={range === 'custom'}
                  onClick={() => {
                     setCustomOpen((value) => !value)
                  }}
                  className={cn(
                     'flex h-10 items-center justify-between rounded-md px-3 text-sm transition-colors duration-150',
                     range === 'custom'
                        ? 'bg-muted font-semibold text-foreground'
                        : 'text-foreground hover:bg-muted'
                  )}
               >
                  {t('custom')}
                  {range === 'custom' ? (
                     <Check className="h-4 w-4" aria-hidden />
                  ) : null}
               </button>
            </div>
            {customOpen ? (
               <div className="mt-2 border-t border-border pt-2">
                  <JalaliRangeCalendar
                     fromIso={from}
                     toIso={to}
                     onApply={(fromIso, toIso) => {
                        go(
                           `/admin?range=custom&from=${fromIso}&to=${toIso}`
                        )
                     }}
                  />
               </div>
            ) : null}
         </PopoverContent>
      </Popover>
   )
}

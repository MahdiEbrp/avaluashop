'use client'

import { Button } from '@/components/admin/ui/button'
import { cn } from '@/lib/utils'
import { toFaDigits, parseIsoDate } from '@/lib/dashboard-range'
import { format } from 'date-fns'
import {
   addMonths,
   eachDayOfInterval,
   endOfMonth,
   format as formatJalali,
   getDay,
   isSameDay,
   isSameMonth,
   isToday,
   startOfMonth,
   subMonths,
} from 'date-fns-jalali'
import { faIR } from 'date-fns-jalali/locale'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'

const WEEKDAYS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'] as const

const gregorianIso = (date: Date) => format(date, 'yyyy-MM-dd')

const jalaliDayLabel = (date: Date) =>
   toFaDigits(formatJalali(date, 'd MMMM yyyy', { locale: faIR }))

interface JalaliRangeCalendarProps {
   /** Gregorian ISO bounds (`yyyy-MM-dd`) for prefill, if any. */
   fromIso?: string
   toIso?: string
   /** Emits Gregorian ISO bounds; the URL contract stays calendar-agnostic. */
   onApply: (fromIso: string, toIso: string) => void
   /**
    * Allow picking days after today (default false — the orders filter is a
    * look-back range). Discount campaigns schedule validity into the future,
    * so they opt in.
    */
   allowFutureDays?: boolean
}

/**
 * Compact Jalali (Persian) calendar for picking a custom range. Weeks start
 * on Saturday; days after today are not selectable.
 */
export const JalaliRangeCalendar = ({
   fromIso,
   toIso,
   onApply,
   allowFutureDays = false,
}: Readonly<JalaliRangeCalendarProps>) => {
   const t = useTranslations('adminDashboard.range')
   const initialFrom = parseIsoDate(fromIso)
   const initialTo = parseIsoDate(toIso)
   const [viewMonth, setViewMonth] = useState<Date>(() =>
      startOfMonth(initialFrom ?? new Date())
   )
   const [from, setFrom] = useState<Date | null>(initialFrom)
   const [to, setTo] = useState<Date | null>(initialTo)

   const monthStart = startOfMonth(viewMonth)
   const monthEnd = endOfMonth(viewMonth)
   const days = eachDayOfInterval({ start: monthStart, end: monthEnd })
   const leadingBlanks = (getDay(monthStart) + 1) % 7
   const atCurrentMonth = !allowFutureDays && isSameMonth(monthStart, new Date())
   const canApply = Boolean(from && to)

   const pickDay = (day: Date) => {
      if (!from || (from && to) || day < from) {
         setFrom(day)
         setTo(null)
         return
      }
      setTo(day)
   }

   const inRange = (day: Date) =>
      Boolean(from && to && day > from && day < to)

   return (
      <div className="w-64 select-none" dir="rtl">
         <div className="mb-2 flex items-center justify-between">
            <button
               type="button"
               aria-label={t('previousMonth')}
               onClick={() => {
                  setViewMonth((month) => subMonths(month, 1))
               }}
               className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground"
            >
               <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
            <p className="text-sm font-semibold tabular-nums">
               {toFaDigits(formatJalali(monthStart, 'MMMM yyyy', { locale: faIR }))}
            </p>
            <button
               type="button"
               aria-label={t('nextMonth')}
               disabled={atCurrentMonth}
               onClick={() => {
                  setViewMonth((month) => addMonths(month, 1))
               }}
               className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
            >
               <ChevronLeft className="h-4 w-4" aria-hidden />
            </button>
         </div>
         <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-muted-foreground">
            {WEEKDAYS.map((day) => (
               <span key={day} className="py-1">
                  {day}
               </span>
            ))}
         </div>
         <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: leadingBlanks }, (_, index) => (
               <span key={`blank-${String(index)}`} />
            ))}
            {days.map((day) => {
               const selected =
                  (from && isSameDay(day, from)) || (to && isSameDay(day, to))
               const isFuture = !allowFutureDays && day > new Date()
               return (
                  <button
                     key={day.toISOString()}
                     type="button"
                     disabled={isFuture}
                     onClick={() => {
                        pickDay(day)
                     }}
                     aria-pressed={Boolean(selected)}
                     className={cn(
                        'h-8 w-8 rounded-full text-xs tabular-nums transition-all duration-150',
                        selected &&
                           'bg-foreground font-semibold text-background',
                        !selected &&
                           inRange(day) &&
                           'bg-muted text-foreground',
                        !selected &&
                           !inRange(day) &&
                           'text-foreground hover:bg-muted',
                        isToday(day) && !selected && 'ring-1 ring-foreground/40',
                        isFuture && 'cursor-not-allowed opacity-30'
                     )}
                  >
                     {toFaDigits(formatJalali(day, 'd'))}
                  </button>
               )
            })}
         </div>
         <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3 text-xs">
            <span className="text-muted-foreground">
               {t('from')}: {from ? jalaliDayLabel(from) : '—'}
               <br />
               {t('to')}: {to ? jalaliDayLabel(to) : '—'}
            </span>
            {canApply && from && to ? (
               <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                     onApply(gregorianIso(from), gregorianIso(to))
                  }}
               >
                  {t('apply')}
               </Button>
            ) : (
               <Button size="sm" type="button" disabled>
                  {t('apply')}
               </Button>
            )}
         </div>
      </div>
   )
}

'use client'

import { JalaliRangeCalendar } from '@/components/admin/dashboard/jalali-range-calendar'
import { FiltersCard } from '@/components/admin/filters-card'
import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import {
   Select,
   SelectContent,
   SelectItem,
   SelectTrigger,
   SelectValue,
} from '@/components/admin/ui/select'
import {
   Popover,
   PopoverContent,
   PopoverTrigger,
} from '@/components/ui/popover'
import { parseIsoDate, toFaDigits } from '@/lib/dashboard-range'
import { toLatinDigits } from '@/lib/digits'
import { cn } from '@/lib/utils'
import messages from '@/message/fa.json'
import { format as formatJalali } from 'date-fns-jalali'
import { faIR } from 'date-fns-jalali/locale'
import {
   CalendarDaysIcon,
   CheckIcon,
   ChevronDownIcon,
   XIcon,
} from 'lucide-react'
import { createTranslator } from 'next-intl'
import { useRouter, useSearchParams } from 'next/navigation'
import { type ReactNode, useState } from 'react'

const paymentsT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminPayments',
})

const ALL = '__all__'
const SORTS = new Set(['newest', 'highest_payable', 'lowest_payable'])
const STATUS_FILTERS = new Set(['Processing', 'Paid', 'Failed', 'Denied'])

const normalizeSort = (raw: string | null): string =>
   raw && SORTS.has(raw) ? raw : 'newest'
const normalizeStatus = (raw: string | null): string =>
   raw && STATUS_FILTERS.has(raw) ? raw : ALL

/** Persian/Arabic keyboard digits → ASCII; empty stays empty. */
const digits = (value: string): string | undefined => {
   const normalized = toLatinDigits(value).trim()

   return normalized || undefined
}

/** Label-over-control field — the label is part of the hit target. */
function Field({
   label,
   children,
   className,
}: Readonly<{ label: string; children: ReactNode; className?: string }>) {
   return (
      <label className={cn('block', className)}>
         <span className="mb-1.5 block text-2xs leading-4 font-medium text-muted-foreground">
            {label}
         </span>
         {children}
      </label>
   )
}

const dayLabel = (iso: string | undefined): string | null => {
   const date = parseIsoDate(iso)

   return date
      ? toFaDigits(formatJalali(date, 'd MMMM yyyy', { locale: faIR }))
      : null
}

/** «۱ آذر ۱۴۰۵ – ۵ آذر ۱۴۰۵» for the trigger; falls back to partial labels. */
function jalaliRangeLabel(from?: string, to?: string): string | null {
   const fromLabel = dayLabel(from)
   const toLabel = dayLabel(to)
   if (fromLabel && toLabel) return `${fromLabel} – ${toLabel}`
   if (fromLabel) return `از ${fromLabel}`
   if (toLabel) return `تا ${toLabel}`

   return null
}

/**
 * URL-driven filter bar: every choice lives in the query string so the
 * server component page can filter with Prisma directly. Payment/sort push
 * immediately; text/date/amount fields apply on submit.
 */
export function PaymentFilters() {
   const router = useRouter()
   const searchParams = useSearchParams()
   const [query, setQuery] = useState(searchParams.get('q') ?? '')
   const [number, setNumber] = useState(searchParams.get('number') ?? '')
   const [from, setFrom] = useState(searchParams.get('from') ?? '')
   const [to, setTo] = useState(searchParams.get('to') ?? '')
   const [minAmount, setMinAmount] = useState(
      searchParams.get('minAmount') ?? ''
   )
   const [maxAmount, setMaxAmount] = useState(
      searchParams.get('maxAmount') ?? ''
   )
   const [dateRangeOpen, setDateRangeOpen] = useState(false)

   const status = normalizeStatus(searchParams.get('status'))
   const sort = normalizeSort(searchParams.get('sort'))
   const rangeLabel = jalaliRangeLabel(from, to)
   const activeCount =
      ['q', 'number', 'from', 'to', 'minAmount', 'maxAmount'].filter((key) =>
         searchParams.get(key)
      ).length +
      (status === ALL ? 0 : 1) +
      (sort === 'newest' ? 0 : 1)

   function push(next: Record<string, string | undefined>) {
      const params = new URLSearchParams()
      const merged: Record<string, string | undefined> = {
         q: query.trim() || undefined,
         number: digits(number),
         from: from || undefined,
         to: to || undefined,
         status: status === ALL ? undefined : status,
         sort: sort === 'newest' ? undefined : sort,
         minAmount: digits(minAmount),
         maxAmount: digits(maxAmount),
         ...next,
      }
      for (const [key, value] of Object.entries(merged)) {
         if (value) params.set(key, value)
      }
      const qs = params.toString()
      router.push(qs ? `/admin/payments?${qs}` : '/admin/payments')
   }

   function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
      event.preventDefault()
      push({})
   }

   return (
      <form onSubmit={onSubmit}>
         <FiltersCard title={paymentsT('filtersTitle')} activeCount={activeCount}>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
               <Field label={paymentsT('filterUserName')}>
                  <Input
                     value={query}
                     onChange={(event) => {
                        setQuery(event.target.value)
                     }}
                     placeholder={paymentsT('filterUserNamePlaceholder')}
                     aria-label={paymentsT('filterUserName')}
                     autoComplete="off"
                     className="h-10"
                  />
               </Field>

               <Field label={paymentsT('filterNumber')}>
                  <Input
                     value={number}
                     onChange={(event) => {
                        setNumber(event.target.value)
                     }}
                     placeholder={paymentsT('filterNumberPlaceholder')}
                     aria-label={paymentsT('filterNumber')}
                     inputMode="numeric"
                     autoComplete="off"
                     className="h-10"
                  />
               </Field>

               <Field label={paymentsT('filterStatus')}>
                  <Select
                     value={status}
                     onValueChange={(value) => {
                        push({ status: value === ALL ? undefined : value })
                     }}
                  >
                     <SelectTrigger
                        className="w-full"
                        aria-label={paymentsT('filterStatus')}
                     >
                        <SelectValue placeholder={paymentsT('filterStatus')} />
                     </SelectTrigger>
                     <SelectContent>
                        <SelectItem value={ALL}>
                           {paymentsT('filterStatusAll')}
                        </SelectItem>
                        <SelectItem value="Processing">
                           {paymentsT('statusProcessing')}
                        </SelectItem>
                        <SelectItem value="Paid">
                           {paymentsT('statusPaid')}
                        </SelectItem>
                        <SelectItem value="Failed">
                           {paymentsT('statusFailed')}
                        </SelectItem>
                        <SelectItem value="Denied">
                           {paymentsT('statusDenied')}
                        </SelectItem>
                     </SelectContent>
                  </Select>
               </Field>

               <Field label={paymentsT('filterSort')}>
                  <Select
                     value={sort}
                     onValueChange={(value) => {
                        push({ sort: value === 'newest' ? undefined : value })
                     }}
                  >
                     <SelectTrigger
                        className="w-full"
                        aria-label={paymentsT('filterSort')}
                     >
                        <SelectValue placeholder={paymentsT('filterSort')} />
                     </SelectTrigger>
                     <SelectContent>
                        <SelectItem value="newest">
                           {paymentsT('sortNewest')}
                        </SelectItem>
                        <SelectItem value="highest_payable">
                           {paymentsT('sortHighest')}
                        </SelectItem>
                        <SelectItem value="lowest_payable">
                           {paymentsT('sortLowest')}
                        </SelectItem>
                     </SelectContent>
                  </Select>
               </Field>

               <Field label={paymentsT('filterDateRange')} className="col-span-2">
                  <Popover open={dateRangeOpen} onOpenChange={setDateRangeOpen}>
                     <PopoverTrigger asChild>
                        <button
                           type="button"
                           aria-label={paymentsT('filterDateRange')}
                           aria-expanded={dateRangeOpen}
                           className="flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 text-sm shadow-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                        >
                           <span
                              className={cn(
                                 'flex min-w-0 items-center gap-2 truncate',
                                 !rangeLabel && 'text-muted-foreground'
                              )}
                           >
                              <CalendarDaysIcon
                                 className="h-4 w-4 shrink-0"
                                 aria-hidden="true"
                              />
                              <span className="truncate tabular-nums">
                                 {rangeLabel ??
                                    paymentsT('filterDateRangePlaceholder')}
                              </span>
                           </span>
                           <ChevronDownIcon
                              className={cn(
                                 'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200',
                                 dateRangeOpen && 'rotate-180'
                              )}
                              aria-hidden="true"
                           />
                        </button>
                     </PopoverTrigger>
                     <PopoverContent align="start" className="w-auto p-2">
                        <JalaliRangeCalendar
                           fromIso={from || undefined}
                           toIso={to || undefined}
                           onApply={(fromIso, toIso) => {
                              setFrom(fromIso)
                              setTo(toIso)
                              setDateRangeOpen(false)
                           }}
                        />
                     </PopoverContent>
                  </Popover>
               </Field>

               <Field label={paymentsT('filterAmountMin')}>
                  <Input
                     type="number"
                     min={0}
                     inputMode="numeric"
                     value={minAmount}
                     onChange={(event) => {
                        setMinAmount(event.target.value)
                     }}
                     placeholder={paymentsT('filterAmountPlaceholder')}
                     aria-label={paymentsT('filterAmountMin')}
                     className="h-10"
                  />
               </Field>

               <Field label={paymentsT('filterAmountMax')}>
                  <Input
                     type="number"
                     min={0}
                     inputMode="numeric"
                     value={maxAmount}
                     onChange={(event) => {
                        setMaxAmount(event.target.value)
                     }}
                     placeholder={paymentsT('filterAmountPlaceholder')}
                     aria-label={paymentsT('filterAmountMax')}
                     className="h-10"
                  />
               </Field>
            </div>

            {/* Footer: actions */}
            <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-border/70 pt-3">
               <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                     setQuery('')
                     setNumber('')
                     setFrom('')
                     setTo('')
                     setMinAmount('')
                     setMaxAmount('')
                     router.push('/admin/payments')
                  }}
               >
                  <XIcon className="me-1 h-4 w-4" aria-hidden="true" />
                  {paymentsT('filterClear')}
               </Button>
               <Button type="submit" size="sm">
                  <CheckIcon className="me-1 h-4 w-4" aria-hidden="true" />
                  {paymentsT('filterApply')}
               </Button>
            </div>
         </FiltersCard>
      </form>
   )
}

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

const ordersT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminOrders',
})

const ALL = '__all__'
const SORTS = new Set(['newest', 'highest_payable', 'lowest_payable'])
const PAID_FILTERS = new Set(['true', 'false'])

const normalizeSort = (raw: string | null): string =>
   raw && SORTS.has(raw) ? raw : 'newest'
const normalizePaid = (raw: string | null): string =>
   raw && PAID_FILTERS.has(raw) ? raw : ALL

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
 * immediately; text/date/amount fields apply on submit. The JSON twin of
 * this contract is `/api/admin/orders`.
 */
export function OrderFilters() {
   const router = useRouter()
   const searchParams = useSearchParams()
   /* Deep links like /admin/orders?userId=… keep working through every push. */
   const userId = searchParams.get('userId') ?? undefined

   const [query, setQuery] = useState(searchParams.get('q') ?? '')
   const [number, setNumber] = useState(searchParams.get('number') ?? '')
   const [from, setFrom] = useState(searchParams.get('from') ?? '')
   const [to, setTo] = useState(searchParams.get('to') ?? '')
   const [minPayable, setMinPayable] = useState(
      searchParams.get('minPayable') ?? ''
   )
   const [maxPayable, setMaxPayable] = useState(
      searchParams.get('maxPayable') ?? ''
   )
   const [dateRangeOpen, setDateRangeOpen] = useState(false)

   const payment = normalizePaid(searchParams.get('isPaid'))
   const sort = normalizeSort(searchParams.get('sort'))
   const rangeLabel = jalaliRangeLabel(from, to)
   /* Active (non-default) filters count — a userId deep link scopes the list
      but is not a filter, so it does not count. */
   const activeCount =
      ['q', 'number', 'from', 'to', 'minPayable', 'maxPayable'].filter((key) =>
         searchParams.get(key)
      ).length +
      (payment === ALL ? 0 : 1) +
      (sort === 'newest' ? 0 : 1)

   function push(next: Record<string, string | undefined>) {
      const params = new URLSearchParams()
      const merged: Record<string, string | undefined> = {
         userId,
         q: query.trim() || undefined,
         number: digits(number),
         from: from || undefined,
         to: to || undefined,
         isPaid: payment === ALL ? undefined : payment,
         sort: sort === 'newest' ? undefined : sort,
         minPayable: digits(minPayable),
         maxPayable: digits(maxPayable),
         ...next,
      }
      for (const [key, value] of Object.entries(merged)) {
         if (value) params.set(key, value)
      }
      const qs = params.toString()
      router.push(qs ? `/admin/orders?${qs}` : '/admin/orders')
   }

   function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
      event.preventDefault()
      push({})
   }

   return (
      <form onSubmit={onSubmit}>
         <FiltersCard title={ordersT('filtersTitle')} activeCount={activeCount}>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
               <Field label={ordersT('filterUserName')}>
                  <Input
                     value={query}
                     onChange={(event) => {
                        setQuery(event.target.value)
                     }}
                     placeholder={ordersT('filterUserNamePlaceholder')}
                     aria-label={ordersT('filterUserName')}
                     autoComplete="off"
                     className="h-10"
                  />
               </Field>

               <Field label={ordersT('filterOrderNumber')}>
                  <Input
                     value={number}
                     onChange={(event) => {
                        setNumber(event.target.value)
                     }}
                     placeholder={ordersT('filterOrderNumberPlaceholder')}
                     aria-label={ordersT('filterOrderNumber')}
                     inputMode="numeric"
                     autoComplete="off"
                     className="h-10"
                  />
               </Field>

               <Field label={ordersT('filterPayment')}>
                  <Select
                     value={payment}
                     onValueChange={(value) => {
                        push({ isPaid: value === ALL ? undefined : value })
                     }}
                  >
                     <SelectTrigger
                        className="w-full"
                        aria-label={ordersT('filterPayment')}
                     >
                        <SelectValue placeholder={ordersT('filterPayment')} />
                     </SelectTrigger>
                     <SelectContent>
                        <SelectItem value={ALL}>
                           {ordersT('filterPaymentAll')}
                        </SelectItem>
                        <SelectItem value="true">
                           {ordersT('filterPaymentPaid')}
                        </SelectItem>
                        <SelectItem value="false">
                           {ordersT('filterPaymentPending')}
                        </SelectItem>
                     </SelectContent>
                  </Select>
               </Field>

               <Field label={ordersT('filterSort')}>
                  <Select
                     value={sort}
                     onValueChange={(value) => {
                        push({ sort: value === 'newest' ? undefined : value })
                     }}
                  >
                     <SelectTrigger
                        className="w-full"
                        aria-label={ordersT('filterSort')}
                     >
                        <SelectValue placeholder={ordersT('filterSort')} />
                     </SelectTrigger>
                     <SelectContent>
                        <SelectItem value="newest">
                           {ordersT('sortNewest')}
                        </SelectItem>
                        <SelectItem value="highest_payable">
                           {ordersT('sortHighest')}
                        </SelectItem>
                        <SelectItem value="lowest_payable">
                           {ordersT('sortLowest')}
                        </SelectItem>
                     </SelectContent>
                  </Select>
               </Field>

               <Field label={ordersT('filterDateRange')} className="col-span-2">
                  <Popover open={dateRangeOpen} onOpenChange={setDateRangeOpen}>
                     <PopoverTrigger asChild>
                        <button
                           type="button"
                           aria-label={ordersT('filterDateRange')}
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
                                    ordersT('filterDateRangePlaceholder')}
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

               <Field label={ordersT('filterAmountMin')}>
                  <Input
                     type="number"
                     min={0}
                     inputMode="numeric"
                     value={minPayable}
                     onChange={(event) => {
                        setMinPayable(event.target.value)
                     }}
                     placeholder={ordersT('filterAmountPlaceholder')}
                     aria-label={ordersT('filterAmountMin')}
                     className="h-10"
                  />
               </Field>

               <Field label={ordersT('filterAmountMax')}>
                  <Input
                     type="number"
                     min={0}
                     inputMode="numeric"
                     value={maxPayable}
                     onChange={(event) => {
                        setMaxPayable(event.target.value)
                     }}
                     placeholder={ordersT('filterAmountPlaceholder')}
                     aria-label={ordersT('filterAmountMax')}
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
                     setMinPayable('')
                     setMaxPayable('')
                     router.push(
                        userId
                           ? `/admin/orders?userId=${userId}`
                           : '/admin/orders'
                     )
                  }}
               >
                  <XIcon className="me-1 h-4 w-4" aria-hidden="true" />
                  {ordersT('filterClear')}
               </Button>
               <Button type="submit" size="sm">
                  <CheckIcon className="me-1 h-4 w-4" aria-hidden="true" />
                  {ordersT('filterApply')}
               </Button>
            </div>
         </FiltersCard>
      </form>
   )
}

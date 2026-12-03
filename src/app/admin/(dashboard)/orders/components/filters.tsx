'use client'

import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import {
   Select,
   SelectContent,
   SelectItem,
   SelectTrigger,
   SelectValue,
} from '@/components/admin/ui/select'
import { cn } from '@/lib/utils'
import messages from '@/message/fa.json'
import {
   CheckIcon,
   ChevronDownIcon,
   ListFilterIcon,
   XIcon,
} from 'lucide-react'
import { createTranslator } from 'next-intl'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState, type ReactNode } from 'react'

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

/** Label-over-control field — the label is part of the hit target. */
function Field({ label, children }: Readonly<{ label: string; children: ReactNode }>) {
   return (
      <label className="block">
         <span className="mb-1.5 block text-2xs leading-4 font-medium text-muted-foreground">
            {label}
         </span>
         {children}
      </label>
   )
}

/**
 * URL-driven filter bar: every choice lives in the query string so the
 * server component page can filter with Prisma directly. Payment/sort push
 * immediately; amount range and brand/category apply on submit.
 */
export function OrderFilters() {
   const router = useRouter()
   const searchParams = useSearchParams()
   /* Deep links like /admin/orders?userId=… keep working through every push. */
   const userId = searchParams.get('userId') ?? undefined

   const [minPayable, setMinPayable] = useState(searchParams.get('minPayable') ?? '')
   const [maxPayable, setMaxPayable] = useState(searchParams.get('maxPayable') ?? '')
   const [brand, setBrand] = useState(searchParams.get('brand') ?? '')
   const [category, setCategory] = useState(searchParams.get('category') ?? '')
   const [advancedOpen, setAdvancedOpen] = useState(
      () => Boolean(searchParams.get('brand')) || Boolean(searchParams.get('category'))
   )

   const payment = normalizePaid(searchParams.get('isPaid'))
   const sort = normalizeSort(searchParams.get('sort'))

   function push(next: Record<string, string | undefined>) {
      const params = new URLSearchParams()
      const merged: Record<string, string | undefined> = {
         userId,
         isPaid: payment === ALL ? undefined : payment,
         sort: sort === 'newest' ? undefined : sort,
         minPayable: minPayable.trim() || undefined,
         maxPayable: maxPayable.trim() || undefined,
         brand: brand.trim() || undefined,
         category: category.trim() || undefined,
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
      <form
         onSubmit={onSubmit}
         className="rounded-xl border border-border bg-card p-3.5"
      >
         {/* Card title */}
         <div className="mb-3 flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-md bg-secondary text-secondary-foreground">
               <ListFilterIcon className="h-4 w-4" aria-hidden="true" />
            </span>
            <h3 className="text-sm font-semibold tracking-tight">
               {ordersT('filtersTitle')}
            </h3>
         </div>

         {/* Primary filters — one aligned row on desktop */}
         <div className="grid grid-cols-2 gap-2 sm:grid-cols-2 lg:grid-cols-4">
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
                     <SelectItem value={ALL}>{ordersT('filterPaymentAll')}</SelectItem>
                     <SelectItem value="true">{ordersT('filterPaymentPaid')}</SelectItem>
                     <SelectItem value="false">{ordersT('filterPaymentPending')}</SelectItem>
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
                     <SelectItem value="newest">{ordersT('sortNewest')}</SelectItem>
                     <SelectItem value="highest_payable">{ordersT('sortHighest')}</SelectItem>
                     <SelectItem value="lowest_payable">{ordersT('sortLowest')}</SelectItem>
                  </SelectContent>
               </Select>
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

         {/* Advanced filters — collapsible */}
         <div
            id="orders-advanced-filters"
            hidden={!advancedOpen}
            className="mt-3 grid grid-cols-2 gap-2 border-t border-dashed border-border pt-3 sm:grid-cols-4"
         >
            <Field label={ordersT('filterBrand')}>
               <Input
                  value={brand}
                  onChange={(event) => {
                     setBrand(event.target.value)
                  }}
                  placeholder={ordersT('filterBrandPlaceholder')}
                  aria-label={ordersT('filterBrand')}
                  className="h-10"
               />
            </Field>
            <Field label={ordersT('filterCategory')}>
               <Input
                  value={category}
                  onChange={(event) => {
                     setCategory(event.target.value)
                  }}
                  placeholder={ordersT('filterCategoryPlaceholder')}
                  aria-label={ordersT('filterCategory')}
                  className="h-10"
               />
            </Field>
         </div>

         {/* Footer: advanced toggle + actions */}
         <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
            <button
               type="button"
               aria-expanded={advancedOpen}
               aria-controls="orders-advanced-filters"
               onClick={() => {
                  setAdvancedOpen((open) => !open)
               }}
               className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-2xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
               <ChevronDownIcon
                  className={cn(
                     'h-4 w-4 transition-transform duration-200',
                     advancedOpen && 'rotate-180'
                  )}
                  aria-hidden="true"
               />
               {ordersT('filterAdvanced')}
            </button>
            <div className="flex items-center gap-2">
               <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                     setMinPayable('')
                     setMaxPayable('')
                     setBrand('')
                     setCategory('')
                     router.push(userId ? `/admin/orders?userId=${userId}` : '/admin/orders')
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
         </div>
      </form>
   )
}

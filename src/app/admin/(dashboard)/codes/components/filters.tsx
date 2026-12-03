'use client'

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
import messages from '@/message/fa.json'
import { CheckIcon, XIcon } from 'lucide-react'
import { createTranslator } from 'next-intl'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState, type ReactNode } from 'react'

const codesT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminCodes',
})

const ALL = '__all__'
const SORTS = new Set(['newest', 'percent_desc', 'percent_asc'])
const STATUSES = new Set(['active', 'upcoming', 'expired', 'exhausted'])

const normalizeSort = (raw: string | null): string =>
   raw && SORTS.has(raw) ? raw : 'newest'
const normalizeStatus = (raw: string | null): string =>
   raw && STATUSES.has(raw) ? raw : ALL

/** Label-over-control field — the label is part of the hit target. */
function Field({
   label,
   children,
}: Readonly<{ label: string; children: ReactNode }>) {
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
 * URL-driven filter bar for the discount codes list: every choice lives in
 * the query string so the server component page can filter and paginate
 * directly. Text applies on submit; the selects push immediately.
 */
export function CodeFilters() {
   const router = useRouter()
   const searchParams = useSearchParams()
   const [query, setQuery] = useState(searchParams.get('q') ?? '')

   const status = normalizeStatus(searchParams.get('status'))
   const sort = normalizeSort(searchParams.get('sort'))
   const activeCount =
      (searchParams.get('q') ? 1 : 0) +
      (status === ALL ? 0 : 1) +
      (sort === 'newest' ? 0 : 1)

   function push(next: Record<string, string | undefined>) {
      const params = new URLSearchParams()
      const merged: Record<string, string | undefined> = {
         q: query.trim() || undefined,
         status: status === ALL ? undefined : status,
         sort: sort === 'newest' ? undefined : sort,
         ...next,
      }
      for (const [key, value] of Object.entries(merged)) {
         if (value) params.set(key, value)
      }
      const qs = params.toString()
      router.push(qs ? `/admin/codes?${qs}` : '/admin/codes')
   }

   function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
      event.preventDefault()
      push({})
   }

   return (
      <form onSubmit={onSubmit}>
         <FiltersCard
            title={codesT('filtersTitle')}
            activeCount={activeCount}
         >
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-3">
               <Field label={codesT('filterSearchLabel')}>
                  <Input
                     value={query}
                     onChange={(event) => {
                        setQuery(event.target.value)
                     }}
                     placeholder={codesT('filterSearchPlaceholder')}
                     aria-label={codesT('filterSearchLabel')}
                     autoComplete="off"
                     className="h-10"
                  />
               </Field>

               <Field label={codesT('filterStatus')}>
                  <Select
                     value={status}
                     onValueChange={(value) => {
                        push({ status: value === ALL ? undefined : value })
                     }}
                  >
                     <SelectTrigger
                        className="w-full"
                        aria-label={codesT('filterStatus')}
                     >
                        <SelectValue placeholder={codesT('filterStatus')} />
                     </SelectTrigger>
                     <SelectContent>
                        <SelectItem value={ALL}>
                           {codesT('filterStatusAll')}
                        </SelectItem>
                        <SelectItem value="active">
                           {codesT('filterStatusActive')}
                        </SelectItem>
                        <SelectItem value="upcoming">
                           {codesT('filterStatusUpcoming')}
                        </SelectItem>
                        <SelectItem value="expired">
                           {codesT('filterStatusExpired')}
                        </SelectItem>
                        <SelectItem value="exhausted">
                           {codesT('filterStatusExhausted')}
                        </SelectItem>
                     </SelectContent>
                  </Select>
               </Field>

               <Field label={codesT('filterSort')}>
                  <Select
                     value={sort}
                     onValueChange={(value) => {
                        push({ sort: value === 'newest' ? undefined : value })
                     }}
                  >
                     <SelectTrigger
                        className="w-full"
                        aria-label={codesT('filterSort')}
                     >
                        <SelectValue placeholder={codesT('filterSort')} />
                     </SelectTrigger>
                     <SelectContent>
                        <SelectItem value="newest">
                           {codesT('sortNewest')}
                        </SelectItem>
                        <SelectItem value="percent_desc">
                           {codesT('sortPercentDesc')}
                        </SelectItem>
                        <SelectItem value="percent_asc">
                           {codesT('sortPercentAsc')}
                        </SelectItem>
                     </SelectContent>
                  </Select>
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
                     router.push('/admin/codes')
                  }}
               >
                  <XIcon className="me-1 h-4 w-4" aria-hidden="true" />
                  {codesT('filterClear')}
               </Button>
               <Button type="submit" size="sm">
                  <CheckIcon className="me-1 h-4 w-4" aria-hidden="true" />
                  {codesT('filterApply')}
               </Button>
            </div>
         </FiltersCard>
      </form>
   )
}

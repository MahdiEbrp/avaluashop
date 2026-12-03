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

const brandsT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminBrands',
})

const ALL = '__all__'
const SORTS = new Set(['title', 'products'])

const normalizeSort = (raw: string | null): string =>
   raw && SORTS.has(raw) ? raw : 'title'
const normalizeProducts = (raw: string | null): string =>
   raw === 'with' || raw === 'without' ? raw : ALL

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
 * URL-driven filter bar for the brands list: every choice lives in the
 * query string so the server component page can filter and paginate
 * directly. Text applies on submit; the selects push immediately.
 */
export function BrandFilters() {
   const router = useRouter()
   const searchParams = useSearchParams()
   const [query, setQuery] = useState(searchParams.get('q') ?? '')

   const products = normalizeProducts(searchParams.get('products'))
   const sort = normalizeSort(searchParams.get('sort'))
   const activeCount =
      (searchParams.get('q') ? 1 : 0) +
      (products === ALL ? 0 : 1) +
      (sort === 'title' ? 0 : 1)

   function push(next: Record<string, string | undefined>) {
      const params = new URLSearchParams()
      const merged: Record<string, string | undefined> = {
         q: query.trim() || undefined,
         products: products === ALL ? undefined : products,
         sort: sort === 'title' ? undefined : sort,
         ...next,
      }
      for (const [key, value] of Object.entries(merged)) {
         if (value) params.set(key, value)
      }
      const qs = params.toString()
      router.push(qs ? `/admin/brands?${qs}` : '/admin/brands')
   }

   function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
      event.preventDefault()
      push({})
   }

   return (
      <form onSubmit={onSubmit}>
         <FiltersCard
            title={brandsT('filtersTitle')}
            activeCount={activeCount}
         >
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-3">
               <Field label={brandsT('filterSearchLabel')}>
                  <Input
                     value={query}
                     onChange={(event) => {
                        setQuery(event.target.value)
                     }}
                     placeholder={brandsT('filterSearchPlaceholder')}
                     aria-label={brandsT('filterSearchLabel')}
                     autoComplete="off"
                     className="h-10"
                  />
               </Field>

               <Field label={brandsT('filterProducts')}>
                  <Select
                     value={products}
                     onValueChange={(value) => {
                        push({ products: value === ALL ? undefined : value })
                     }}
                  >
                     <SelectTrigger
                        className="w-full"
                        aria-label={brandsT('filterProducts')}
                     >
                        <SelectValue placeholder={brandsT('filterProducts')} />
                     </SelectTrigger>
                     <SelectContent>
                        <SelectItem value={ALL}>
                           {brandsT('filterProductsAll')}
                        </SelectItem>
                        <SelectItem value="with">
                           {brandsT('filterProductsWith')}
                        </SelectItem>
                        <SelectItem value="without">
                           {brandsT('filterProductsWithout')}
                        </SelectItem>
                     </SelectContent>
                  </Select>
               </Field>

               <Field label={brandsT('filterSort')}>
                  <Select
                     value={sort}
                     onValueChange={(value) => {
                        push({ sort: value === 'title' ? undefined : value })
                     }}
                  >
                     <SelectTrigger
                        className="w-full"
                        aria-label={brandsT('filterSort')}
                     >
                        <SelectValue placeholder={brandsT('filterSort')} />
                     </SelectTrigger>
                     <SelectContent>
                        <SelectItem value="title">
                           {brandsT('sortTitle')}
                        </SelectItem>
                        <SelectItem value="products">
                           {brandsT('sortProducts')}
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
                     router.push('/admin/brands')
                  }}
               >
                  <XIcon className="me-1 h-4 w-4" aria-hidden="true" />
                  {brandsT('filterClear')}
               </Button>
               <Button type="submit" size="sm">
                  <CheckIcon className="me-1 h-4 w-4" aria-hidden="true" />
                  {brandsT('filterApply')}
               </Button>
            </div>
         </FiltersCard>
      </form>
   )
}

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

const categoriesT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminCategories',
})

const ALL = '__all__'
const SORTS = new Set(['default', 'title', 'products'])

const normalizeSort = (raw: string | null): string =>
   raw && SORTS.has(raw) ? raw : 'default'
const normalizeStatus = (raw: string | null): string =>
   raw === 'active' || raw === 'inactive' ? raw : ALL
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
 * URL-driven filter bar for the category tree: every choice lives in the
 * query string so the server component page can prune the tree directly.
 * Text applies on submit; the selects push immediately.
 */
export function CategoryFilters() {
   const router = useRouter()
   const searchParams = useSearchParams()
   const [query, setQuery] = useState(searchParams.get('q') ?? '')

   const status = normalizeStatus(searchParams.get('status'))
   const products = normalizeProducts(searchParams.get('products'))
   const sort = normalizeSort(searchParams.get('sort'))
   const activeCount =
      (searchParams.get('q') ? 1 : 0) +
      (status === ALL ? 0 : 1) +
      (products === ALL ? 0 : 1) +
      (sort === 'default' ? 0 : 1)

   function push(next: Record<string, string | undefined>) {
      const params = new URLSearchParams()
      const merged: Record<string, string | undefined> = {
         q: query.trim() || undefined,
         status: status === ALL ? undefined : status,
         products: products === ALL ? undefined : products,
         sort: sort === 'default' ? undefined : sort,
         ...next,
      }
      for (const [key, value] of Object.entries(merged)) {
         if (value) params.set(key, value)
      }
      const qs = params.toString()
      router.push(qs ? `/admin/categories?${qs}` : '/admin/categories')
   }

   function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
      event.preventDefault()
      push({})
   }

   return (
      <form onSubmit={onSubmit}>
         <FiltersCard
            title={categoriesT('filtersTitle')}
            activeCount={activeCount}
         >
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-2 lg:grid-cols-4">
               <Field label={categoriesT('filterSearchLabel')}>
                  <Input
                     value={query}
                     onChange={(event) => {
                        setQuery(event.target.value)
                     }}
                     placeholder={categoriesT('filterSearchPlaceholder')}
                     aria-label={categoriesT('filterSearchLabel')}
                     autoComplete="off"
                     className="h-10"
                  />
               </Field>

               <Field label={categoriesT('filterStatus')}>
                  <Select
                     value={status}
                     onValueChange={(value) => {
                        push({ status: value === ALL ? undefined : value })
                     }}
                  >
                     <SelectTrigger
                        className="w-full"
                        aria-label={categoriesT('filterStatus')}
                     >
                        <SelectValue placeholder={categoriesT('filterStatus')} />
                     </SelectTrigger>
                     <SelectContent>
                        <SelectItem value={ALL}>
                           {categoriesT('filterStatusAll')}
                        </SelectItem>
                        <SelectItem value="active">
                           {categoriesT('statusActive')}
                        </SelectItem>
                        <SelectItem value="inactive">
                           {categoriesT('statusInactive')}
                        </SelectItem>
                     </SelectContent>
                  </Select>
               </Field>

               <Field label={categoriesT('filterProducts')}>
                  <Select
                     value={products}
                     onValueChange={(value) => {
                        push({ products: value === ALL ? undefined : value })
                     }}
                  >
                     <SelectTrigger
                        className="w-full"
                        aria-label={categoriesT('filterProducts')}
                     >
                        <SelectValue placeholder={categoriesT('filterProducts')} />
                     </SelectTrigger>
                     <SelectContent>
                        <SelectItem value={ALL}>
                           {categoriesT('filterProductsAll')}
                        </SelectItem>
                        <SelectItem value="with">
                           {categoriesT('filterProductsWith')}
                        </SelectItem>
                        <SelectItem value="without">
                           {categoriesT('filterProductsWithout')}
                        </SelectItem>
                     </SelectContent>
                  </Select>
               </Field>

               <Field label={categoriesT('filterSort')}>
                  <Select
                     value={sort}
                     onValueChange={(value) => {
                        push({ sort: value === 'default' ? undefined : value })
                     }}
                  >
                     <SelectTrigger
                        className="w-full"
                        aria-label={categoriesT('filterSort')}
                     >
                        <SelectValue placeholder={categoriesT('filterSort')} />
                     </SelectTrigger>
                     <SelectContent>
                        <SelectItem value="default">
                           {categoriesT('sortDefault')}
                        </SelectItem>
                        <SelectItem value="title">
                           {categoriesT('sortTitle')}
                        </SelectItem>
                        <SelectItem value="products">
                           {categoriesT('sortProducts')}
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
                     router.push('/admin/categories')
                  }}
               >
                  <XIcon className="me-1 h-4 w-4" aria-hidden="true" />
                  {categoriesT('filterClear')}
               </Button>
               <Button type="submit" size="sm">
                  <CheckIcon className="me-1 h-4 w-4" aria-hidden="true" />
                  {categoriesT('filterApply')}
               </Button>
            </div>
         </FiltersCard>
      </form>
   )
}

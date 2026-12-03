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
import { cn } from '@/lib/utils'
import messages from '@/message/fa.json'
import { CheckIcon, ChevronDownIcon, SearchIcon, XIcon } from 'lucide-react'
import { createTranslator } from 'next-intl'
import { useRouter, useSearchParams } from 'next/navigation'
import { type ReactNode, useState } from 'react'

const productsT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminProducts',
})

export interface ProductFilterOption {
   id: string
   title: string
}

const ALL = '__all__'

interface ProductsFiltersProps {
   categories: ProductFilterOption[]
   brands: ProductFilterOption[]
}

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
 * URL-driven filter bar: every choice lives in the query string so the
 * server component page can filter with Prisma directly. Primary filters
 * stay on one row; discount moved into the «فیلتر پیشرفته» disclosure.
 */
export function ProductsFilters({
   categories,
   brands,
}: Readonly<ProductsFiltersProps>) {
   const router = useRouter()
   const searchParams = useSearchParams()
   const [query, setQuery] = useState(searchParams.get('q') ?? '')
   /* Keep the advanced row open when its filter is already active in the URL. */
   const [advancedOpen, setAdvancedOpen] = useState(
      () => searchParams.get('discount') === '1'
   )

   const category = searchParams.get('category') ?? ALL
   const brand = searchParams.get('brand') ?? ALL
   const availability = searchParams.get('availability') ?? ALL
   const discount = searchParams.get('discount') === '1' ? 'discounted' : ALL
   const stock = searchParams.get('stock') ?? ALL
   const activeCount =
      ['q', 'category', 'brand', 'availability', 'stock'].filter((key) =>
         searchParams.get(key)
      ).length + (discount === 'discounted' ? 1 : 0)

   function push(next: Record<string, string | undefined>) {
      const params = new URLSearchParams()
      const merged: Record<string, string | undefined> = {
         q: query.trim() || undefined,
         category: category === ALL ? undefined : category,
         brand: brand === ALL ? undefined : brand,
         availability: availability === ALL ? undefined : availability,
         discount: discount === 'discounted' ? '1' : undefined,
         stock: stock === ALL ? undefined : stock,
         ...next,
      }
      for (const [key, value] of Object.entries(merged)) {
         if (value) params.set(key, value)
      }
      const qs = params.toString()
      router.push(qs ? `/admin/products?${qs}` : '/admin/products')
   }

   function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
      event.preventDefault()
      push({})
   }

   return (
      <form onSubmit={onSubmit}>
         <FiltersCard
            title={productsT('filtersTitle')}
            activeCount={activeCount}
         >
            {/* Full-width search */}
            <div className="relative">
               <SearchIcon
                  className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
               />
               <Input
                  value={query}
                  onChange={(event) => {
                     setQuery(event.target.value)
                  }}
                  placeholder={productsT('filterSearchPlaceholder')}
                  aria-label={productsT('filterSearchLabel')}
                  className="h-10 ps-9"
               />
            </div>

            {/* Primary filters — one aligned row on desktop */}
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-2 lg:grid-cols-4">
               <Field label={productsT('filterCategory')}>
                  <Select
                     value={category}
                     onValueChange={(value) => {
                        push({ category: value === ALL ? undefined : value })
                     }}
                  >
                     <SelectTrigger
                        className="w-full"
                        aria-label={productsT('filterCategory')}
                     >
                        <SelectValue
                           placeholder={productsT('filterCategory')}
                        />
                     </SelectTrigger>
                     <SelectContent>
                        <SelectItem value={ALL}>
                           {productsT('filterAll')}
                        </SelectItem>
                        {categories.map((option) => (
                           <SelectItem key={option.id} value={option.id}>
                              {option.title}
                           </SelectItem>
                        ))}
                     </SelectContent>
                  </Select>
               </Field>

               <Field label={productsT('filterBrand')}>
                  <Select
                     value={brand}
                     onValueChange={(value) => {
                        push({ brand: value === ALL ? undefined : value })
                     }}
                  >
                     <SelectTrigger
                        className="w-full"
                        aria-label={productsT('filterBrand')}
                     >
                        <SelectValue placeholder={productsT('filterBrand')} />
                     </SelectTrigger>
                     <SelectContent>
                        <SelectItem value={ALL}>
                           {productsT('filterAll')}
                        </SelectItem>
                        {brands.map((option) => (
                           <SelectItem key={option.id} value={option.id}>
                              {option.title}
                           </SelectItem>
                        ))}
                     </SelectContent>
                  </Select>
               </Field>

               <Field label={productsT('filterAvailability')}>
                  <Select
                     value={availability}
                     onValueChange={(value) => {
                        push({
                           availability: value === ALL ? undefined : value,
                        })
                     }}
                  >
                     <SelectTrigger
                        className="w-full"
                        aria-label={productsT('filterAvailability')}
                     >
                        <SelectValue
                           placeholder={productsT('filterAvailability')}
                        />
                     </SelectTrigger>
                     <SelectContent>
                        <SelectItem value={ALL}>
                           {productsT('filterAll')}
                        </SelectItem>
                        <SelectItem value="available">
                           {productsT('filterAvailable')}
                        </SelectItem>
                        <SelectItem value="unavailable">
                           {productsT('filterUnavailable')}
                        </SelectItem>
                     </SelectContent>
                  </Select>
               </Field>

               <Field label={productsT('filterStock')}>
                  <Select
                     value={stock}
                     onValueChange={(value) => {
                        push({ stock: value === ALL ? undefined : value })
                     }}
                  >
                     <SelectTrigger
                        className="w-full"
                        aria-label={productsT('filterStock')}
                     >
                        <SelectValue placeholder={productsT('filterStock')} />
                     </SelectTrigger>
                     <SelectContent>
                        <SelectItem value={ALL}>
                           {productsT('filterAll')}
                        </SelectItem>
                        <SelectItem value="low">
                           {productsT('filterStockLow')}
                        </SelectItem>
                        <SelectItem value="out">
                           {productsT('filterStockOut')}
                        </SelectItem>
                     </SelectContent>
                  </Select>
               </Field>
            </div>

            {/* Advanced filters — collapsible, keeps the discount select out of the way */}
            <div
               id="products-advanced-filters"
               hidden={!advancedOpen}
               className="mt-3 grid grid-cols-2 gap-2 border-t border-dashed border-border pt-3 sm:grid-cols-4"
            >
               <Field label={productsT('filterDiscount')}>
                  <Select
                     value={discount}
                     onValueChange={(value) => {
                        push({
                           discount: value === 'discounted' ? '1' : undefined,
                        })
                     }}
                  >
                     <SelectTrigger
                        className="w-full"
                        aria-label={productsT('filterDiscount')}
                     >
                        <SelectValue
                           placeholder={productsT('filterDiscount')}
                        />
                     </SelectTrigger>
                     <SelectContent>
                        <SelectItem value={ALL}>
                           {productsT('filterAll')}
                        </SelectItem>
                        <SelectItem value="discounted">
                           {productsT('filterDiscounted')}
                        </SelectItem>
                     </SelectContent>
                  </Select>
               </Field>
            </div>

            {/* Footer: advanced toggle + actions */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
               <button
                  type="button"
                  aria-expanded={advancedOpen}
                  aria-controls="products-advanced-filters"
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
                  {productsT('filterAdvanced')}
               </button>
               <div className="flex items-center gap-2">
                  <Button
                     type="button"
                     size="sm"
                     variant="ghost"
                     onClick={() => {
                        setQuery('')
                        router.push('/admin/products')
                     }}
                  >
                     <XIcon className="me-1 h-4 w-4" aria-hidden="true" />
                     {productsT('filterClear')}
                  </Button>
                  <Button type="submit" size="sm">
                     <CheckIcon className="me-1 h-4 w-4" aria-hidden="true" />
                     {productsT('filterApply')}
                  </Button>
               </div>
            </div>
         </FiltersCard>
      </form>
   )
}

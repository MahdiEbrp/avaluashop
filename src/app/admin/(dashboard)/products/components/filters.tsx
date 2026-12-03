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
import messages from '@/message/fa.json'
import { SearchIcon, XIcon } from 'lucide-react'
import { createTranslator } from 'next-intl'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'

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

/**
 * URL-driven filter bar: every choice lives in the query string so the
 * server component page can filter with Prisma directly.
 */
export function ProductsFilters({ categories, brands }: Readonly<ProductsFiltersProps>) {
   const router = useRouter()
   const searchParams = useSearchParams()
   const [query, setQuery] = useState(searchParams.get('q') ?? '')

   const category = searchParams.get('category') ?? ALL
   const brand = searchParams.get('brand') ?? ALL
   const availability = searchParams.get('availability') ?? ALL
   const discount = searchParams.get('discount') === '1' ? 'discounted' : ALL
   const stock = searchParams.get('stock') ?? ALL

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
      <form
         onSubmit={onSubmit}
         className="grid gap-2 rounded-xl border border-border bg-card p-3 shadow-sm md:grid-cols-12 md:items-center"
      >
         <div className="relative md:col-span-4">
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
               className="ps-9"
            />
         </div>

         <Select
            value={category}
            onValueChange={(value) => {
               push({ category: value === ALL ? undefined : value })
            }}
         >
            <SelectTrigger className="md:col-span-2" aria-label={productsT('filterCategory')}>
               <SelectValue placeholder={productsT('filterCategory')} />
            </SelectTrigger>
            <SelectContent>
               <SelectItem value={ALL}>{productsT('filterAll')}</SelectItem>
               {categories.map((option) => (
                  <SelectItem key={option.id} value={option.id}>
                     {option.title}
                  </SelectItem>
               ))}
            </SelectContent>
         </Select>

         <Select
            value={brand}
            onValueChange={(value) => {
               push({ brand: value === ALL ? undefined : value })
            }}
         >
            <SelectTrigger className="md:col-span-2" aria-label={productsT('filterBrand')}>
               <SelectValue placeholder={productsT('filterBrand')} />
            </SelectTrigger>
            <SelectContent>
               <SelectItem value={ALL}>{productsT('filterAll')}</SelectItem>
               {brands.map((option) => (
                  <SelectItem key={option.id} value={option.id}>
                     {option.title}
                  </SelectItem>
               ))}
            </SelectContent>
         </Select>

         <Select
            value={availability}
            onValueChange={(value) => {
               push({ availability: value === ALL ? undefined : value })
            }}
         >
            <SelectTrigger className="md:col-span-2" aria-label={productsT('filterAvailability')}>
               <SelectValue placeholder={productsT('filterAvailability')} />
            </SelectTrigger>
            <SelectContent>
               <SelectItem value={ALL}>{productsT('filterAll')}</SelectItem>
               <SelectItem value="available">{productsT('filterAvailable')}</SelectItem>
               <SelectItem value="unavailable">{productsT('filterUnavailable')}</SelectItem>
            </SelectContent>
         </Select>

         <Select
            value={discount}
            onValueChange={(value) => {
               push({ discount: value === 'discounted' ? '1' : undefined })
            }}
         >
            <SelectTrigger className="md:col-span-2" aria-label={productsT('filterDiscount')}>
               <SelectValue placeholder={productsT('filterDiscount')} />
            </SelectTrigger>
            <SelectContent>
               <SelectItem value={ALL}>{productsT('filterAll')}</SelectItem>
               <SelectItem value="discounted">{productsT('filterDiscounted')}</SelectItem>
            </SelectContent>
         </Select>

         <Select
            value={stock}
            onValueChange={(value) => {
               push({ stock: value === ALL ? undefined : value })
            }}
         >
            <SelectTrigger className="md:col-span-2" aria-label={productsT('filterStock')}>
               <SelectValue placeholder={productsT('filterStock')} />
            </SelectTrigger>
            <SelectContent>
               <SelectItem value={ALL}>{productsT('filterAll')}</SelectItem>
               <SelectItem value="low">{productsT('filterStockLow')}</SelectItem>
               <SelectItem value="out">{productsT('filterStockOut')}</SelectItem>
            </SelectContent>
         </Select>

         <div className="flex items-center gap-2 md:col-span-12 md:justify-end">
            <Button type="submit" size="sm">
               <SearchIcon className="me-1 h-4 w-4" aria-hidden="true" />
               {productsT('filterApply')}
            </Button>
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
         </div>
      </form>
   )
}

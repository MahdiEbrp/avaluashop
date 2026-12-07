'use client'

import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import {
   Popover,
   PopoverContent,
   PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import messages from '@/message/fa.json'
import { CheckIcon, SearchIcon, SlidersHorizontalIcon, XIcon } from 'lucide-react'
import { createTranslator } from 'next-intl'
import { useRouter, useSearchParams } from 'next/navigation'
import * as React from 'react'

const productsT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminProducts',
})

export interface ProductFilterOption {
   id: string
   title: string
}

interface ProductsFiltersProps {
   categories: ProductFilterOption[]
   brands: ProductFilterOption[]
}

const ALL = '__all__'
const SEARCH_DEBOUNCE_MS = 350

/**
 * The title behind an id. A chip exists only when its parameter does, and every
 * id we are handed came from the same rows the picker renders, so the lookup is
 * total; the id itself is the honest fallback for a link that outlived the row.
 */
function titleOf(options: ProductFilterOption[], id: string): string {
   return options.find((option) => option.id === id)?.title ?? id
}

/** One removable filter, ready to render as a chip. */
interface ActiveChip {
   key: string
   label: string
   /** Clears exactly this filter, leaving the others alone. */
   next: Record<string, string | undefined>
}

/** A single choice in the filters popover, with its own reset. */
function FilterRow({
   label,
   value,
   onChange,
   options,
}: Readonly<{
   label: string
   value: string
   onChange: (next: string) => void
   options: { value: string; label: string }[]
}>) {
   return (
      <div className="flex flex-col gap-1.5">
         <span className="text-muted-foreground text-xs font-medium">
            {label}
         </span>
         <div
            role="group"
            aria-label={label}
            className="flex flex-wrap gap-1"
         >
            {options.map((option) => {
               const active = option.value === value
               return (
                  <button
                     key={option.value}
                     type="button"
                     aria-pressed={active}
                     onClick={() => {
                        onChange(option.value)
                     }}
                     className={cn(
                        'inline-flex h-8 items-center gap-1 rounded-sm px-2.5 text-xs transition-colors',
                        active
                           ? 'bg-primary text-primary-foreground font-medium'
                           : 'bg-secondary text-muted-foreground hover:text-foreground'
                     )}
                  >
                     {active ? (
                        <CheckIcon className="size-3.5" aria-hidden />
                     ) : null}
                     {option.label}
                  </button>
               )
            })}
         </div>
      </div>
   )
}

/**
 * Search and filters for the products list.
 *
 * Every choice lives in the query string so the server component can filter in
 * Prisma; this component only translates clicks into URLs. Three things
 * changed from the card that used to sit here:
 *
 * 1. Search is always visible and 320px wide. It was the first field of a form
 *    with a submit button, so finding one product took a click and an Enter.
 * 2. The four selects moved into one popover. As a row they took a full line
 *    of height to show four values that are usually «همه».
 * 3. Active filters become chips you can remove one at a time. The only way
 *    back was «پاک‌سازی», which threw away all of them.
 */
export function ProductsFilters({
   categories,
   brands,
}: Readonly<ProductsFiltersProps>) {
   const router = useRouter()
   const searchParams = useSearchParams()

   /* The input is uncontrolled by the URL while the user types: binding it to
      the query string would push a route on every keystroke. `useEffect` syncs
      it back when the URL changes from the outside (a chip, the back button). */
   const urlQuery = searchParams.get('q') ?? ''
   const [query, setQuery] = React.useState(urlQuery)
   const [filtersOpen, setFiltersOpen] = React.useState(false)
   const lastPushed = React.useRef(urlQuery)

   const category = searchParams.get('category') ?? ALL
   const brand = searchParams.get('brand') ?? ALL
   const availability = searchParams.get('availability') ?? ALL
   const stock = searchParams.get('stock') ?? ALL

   const current = React.useMemo(
      () => ({
         q: urlQuery.trim() || undefined,
         category: category === ALL ? undefined : category,
         brand: brand === ALL ? undefined : brand,
         availability: availability === ALL ? undefined : availability,
         discount: searchParams.get('discount') === '1' ? '1' : undefined,
         stock: stock === ALL ? undefined : stock,
      }),
      [availability, brand, category, searchParams, stock, urlQuery]
   )

   const push = React.useCallback(
      (next: Record<string, string | undefined>) => {
         const merged = { ...current, ...next }
         const params = new URLSearchParams()
         for (const [key, value] of Object.entries(merged)) {
            if (value) params.set(key, value)
         }
         const qs = params.toString()
         router.push(qs ? `/admin/products?${qs}` : '/admin/products')
      },
      [current, router]
   )

   /* Debounce the search. `lastPushed` keeps the sync effect below from
      resetting the caret, and keeps a second identical push from re-querying. */
   React.useEffect(() => {
      const trimmed = query.trim()
      if (trimmed === lastPushed.current.trim()) return

      const timer = setTimeout(() => {
         lastPushed.current = trimmed
         /* `trimmed` is non-empty here: clearing the box back to '' matches
            `lastPushed` and returns above, so there is no falsy arm. */
         push({ q: trimmed })
      }, SEARCH_DEBOUNCE_MS)

      return () => {
         clearTimeout(timer)
      }
   }, [push, query])

   /* URL changed from outside the input (chip, clear-all, back button). */
   React.useEffect(() => {
      if (urlQuery === lastPushed.current) return
      lastPushed.current = urlQuery
      setQuery(urlQuery)
   }, [urlQuery])

   const chips: ActiveChip[] = []
   if (current.q) {
      chips.push({
         key: 'q',
         label: `«${current.q}»`,
         next: { q: undefined },
      })
   }
   if (current.category) {
      chips.push({
         key: 'category',
         /* The chip only exists because the param does, and ids come from the
            same list the picker offers — so the lookup cannot miss. */
         label: titleOf(categories, current.category),
         next: { category: undefined },
      })
   }
   if (current.brand) {
      chips.push({
         key: 'brand',
         label: titleOf(brands, current.brand),
         next: { brand: undefined },
      })
   }
   if (current.availability) {
      chips.push({
         key: 'availability',
         label:
            current.availability === 'available'
               ? productsT('filterAvailable')
               : productsT('filterUnavailable'),
         next: { availability: undefined },
      })
   }
   if (current.stock) {
      chips.push({
         key: 'stock',
         label:
            current.stock === 'low'
               ? productsT('filterStockLow')
               : productsT('filterStockOut'),
         next: { stock: undefined },
      })
   }
   if (current.discount) {
      chips.push({
         key: 'discount',
         label: productsT('filterDiscounted'),
         next: { discount: undefined },
      })
   }

   const clearAll = () => {
      lastPushed.current = ''
      setQuery('')
      router.push('/admin/products')
   }

   return (
      <div className="flex flex-col gap-3">
         <div className="flex flex-wrap items-center gap-2">
            {/* Search — always visible, 320px on desktop, full width on a
                phone, where a 320px field would push the filters button off
                the screen. */}
            <div className="relative w-full sm:w-80">
               <SearchIcon
                  className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2"
                  aria-hidden
               />
               <Input
                  value={query}
                  onChange={(event) => {
                     setQuery(event.target.value)
                  }}
                  placeholder={productsT('filterSearchPlaceholder')}
                  aria-label={productsT('filterSearchLabel')}
                  className="h-10 ps-9 pe-9"
               />
               {query ? (
                  <button
                     type="button"
                     aria-label={productsT('filterClear')}
                     onClick={() => {
                        lastPushed.current = ''
                        setQuery('')
                        push({ q: undefined })
                     }}
                     className="text-muted-foreground hover:text-foreground absolute end-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-sm transition-colors"
                  >
                     <XIcon className="size-3.5" aria-hidden />
                  </button>
               ) : null}
            </div>

            <Popover open={filtersOpen} onOpenChange={setFiltersOpen}>
               <PopoverTrigger asChild>
                  <Button variant="outline" className="h-10 gap-2">
                     <SlidersHorizontalIcon className="size-4" aria-hidden />
                     {productsT('filters')}
                     {chips.length > 0 ? (
                        <span className="bg-primary text-primary-foreground grid size-5 place-items-center rounded-full text-xs tabular-nums">
                           {chips.length}
                        </span>
                     ) : null}
                  </Button>
               </PopoverTrigger>
               <PopoverContent align="start" tone="panel">
                  <div className="flex flex-col gap-4">
                     <FilterRow
                        label={productsT('filterCategory')}
                        value={category}
                        onChange={(value) => {
                           push({
                              category: value === ALL ? undefined : value,
                           })
                        }}
                        options={[
                           { value: ALL, label: productsT('filterAll') },
                           ...categories.map((option) => ({
                              value: option.id,
                              label: option.title,
                           })),
                        ]}
                     />
                     <FilterRow
                        label={productsT('filterBrand')}
                        value={brand}
                        onChange={(value) => {
                           push({ brand: value === ALL ? undefined : value })
                        }}
                        options={[
                           { value: ALL, label: productsT('filterAll') },
                           ...brands.map((option) => ({
                              value: option.id,
                              label: option.title,
                           })),
                        ]}
                     />
                     <FilterRow
                        label={productsT('filterAvailability')}
                        value={availability}
                        onChange={(value) => {
                           push({
                              availability:
                                 value === ALL ? undefined : value,
                           })
                        }}
                        options={[
                           { value: ALL, label: productsT('filterAll') },
                           {
                              value: 'available',
                              label: productsT('filterAvailable'),
                           },
                           {
                              value: 'unavailable',
                              label: productsT('filterUnavailable'),
                           },
                        ]}
                     />
                     <FilterRow
                        label={productsT('filterStock')}
                        value={stock}
                        onChange={(value) => {
                           push({ stock: value === ALL ? undefined : value })
                        }}
                        options={[
                           { value: ALL, label: productsT('filterAll') },
                           {
                              value: 'low',
                              label: productsT('filterStockLow'),
                           },
                           {
                              value: 'out',
                              label: productsT('filterStockOut'),
                           },
                        ]}
                     />
                     <FilterRow
                        label={productsT('filterDiscount')}
                        value={current.discount ?? ALL}
                        onChange={(value) => {
                           push({
                              discount: value === ALL ? undefined : '1',
                           })
                        }}
                        options={[
                           { value: ALL, label: productsT('filterAll') },
                           {
                              value: 'discounted',
                              label: productsT('filterDiscounted'),
                           },
                        ]}
                     />
                  </div>
               </PopoverContent>
            </Popover>

            {chips.length > 0 ? (
               <Button
                  variant="ghost"
                  onClick={clearAll}
                  className="text-muted-foreground h-10"
               >
                  <XIcon className="size-4" aria-hidden />
                  {productsT('filterClear')}
               </Button>
            ) : null}
         </div>

         {/* Chips: one per active filter, each removable on its own. */}
         {chips.length > 0 ? (
            <ul className="flex flex-wrap items-center gap-1.5">
               {chips.map((chip) => (
                  <li key={chip.key}>
                     <button
                        type="button"
                        onClick={() => {
                           push(chip.next)
                        }}
                        aria-label={`${productsT('filterClear')}: ${chip.label}`}
                        className="bg-secondary text-secondary-foreground hover:bg-secondary/80 inline-flex h-7 items-center gap-1.5 rounded-sm pe-1.5 ps-2.5 text-xs transition-colors"
                     >
                        {chip.label}
                        <XIcon className="size-3" aria-hidden />
                     </button>
                  </li>
               ))}
               <li>
                  <button
                     type="button"
                     onClick={clearAll}
                     className="text-muted-foreground hover:text-foreground inline-flex h-7 items-center px-1.5 text-xs underline-offset-2 transition-colors hover:underline"
                  >
                     {productsT('clearFilters')}
                  </button>
               </li>
            </ul>
         ) : null}
      </div>
   )
}

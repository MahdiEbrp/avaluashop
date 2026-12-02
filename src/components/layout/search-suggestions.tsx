import { cn } from '@/lib/utils'
import { Loader2Icon, SearchIcon, ArrowLeftIcon } from 'lucide-react'
import Image from 'next/image'

export interface SuggestProduct {
   id: string
   title: string
   image: string | null
   brand: string | null
}

export interface SuggestResults {
   products: SuggestProduct[]
   suggestions: string[]
}

/**
 * The combobox listbox rendered under the search input (and inside the mobile
 * overlay). Keyboard state (`activeIndex`) is owned by the parent so input
 * and list share one state machine; pointer users get onMouseDown selection
 * (preventing input blur) and hover-to-activate.
 */
export function SearchSuggestions({
   query,
   results,
   loading,
   activeIndex,
   listboxId,
   optionId,
   onSelectProduct,
   onSelectQuery,
   onSelectSuggestion,
   onHover,
   showAllLabel,
   noResultsLabel,
   suggestionsLabel,
   className,
   anchored = true,
}: Readonly<{
   query: string
   results: SuggestResults
   loading: boolean
   activeIndex: number
   listboxId: string
   optionId: (index: number) => string
   onSelectProduct: (product: SuggestProduct) => void
   onSelectQuery: () => void
   onSelectSuggestion: (suggestion: string) => void
   onHover: (index: number) => void
   showAllLabel: string
   noResultsLabel: string
   suggestionsLabel: string
   className?: string
   /** false renders in normal flow (mobile overlay) instead of absolute. */
   anchored?: boolean
}>) {
   const { products, suggestions } = results
   const showAllIndex = products.length
   const trimmed = query.trim()

   return (
      <div
         id={listboxId}
         role="listbox"
         aria-label={suggestionsLabel}
         className={cn(
            anchored
               ? 'absolute inset-x-0 top-[calc(100%+0.5rem)] z-50 max-h-[70svh] overflow-y-auto rounded-2xl border border-border bg-popover p-2 shadow-xl'
               : 'max-h-none w-full',
            className
         )}
      >
         {loading ? (
            <div className="flex items-center justify-center gap-2 p-6 text-xs text-muted-foreground">
               <Loader2Icon className="h-4 w-4 animate-spin" aria-hidden="true" />
               در حال جستجو…
            </div>
         ) : null}

         {!loading && products.length === 0 && suggestions.length === 0 ? (
            <p className="p-6 text-center text-xs text-muted-foreground">
               {noResultsLabel}
            </p>
         ) : null}

         {!loading && suggestions.length > 0 ? (
            <div className="mb-1 flex flex-wrap items-center gap-1.5 border-b border-border pb-2">
               <SearchIcon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
               {suggestions.map((suggestion) => (
                  <button
                     key={suggestion}
                     type="button"
                     onMouseDown={(event) => {
                        event.preventDefault()
                        onSelectSuggestion(suggestion)
                     }}
                     className="rounded-full bg-secondary px-2.5 py-1 text-[11px] font-medium text-foreground transition hover:bg-digikala-soft hover:text-digikala"
                  >
                     {suggestion}
                  </button>
               ))}
            </div>
         ) : null}

         {products.map((product, index) => {
            const isActive = activeIndex === index
            return (
               <button
                  key={product.id}
                  id={optionId(index)}
                  role="option"
                  aria-selected={isActive}
                  type="button"
                  onMouseDown={(event) => {
                     event.preventDefault()
                     onSelectProduct(product)
                  }}
                  onMouseEnter={() => {
                     onHover(index)
                  }}
                  className={cn(
                     'flex w-full items-center gap-3 rounded-xl p-2 text-right transition-colors',
                     isActive ? 'bg-digikala-soft' : 'hover:bg-secondary'
                  )}
               >
                  <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-secondary">
                     {product.image ? (
                        <Image
                           src={product.image}
                           alt=""
                           fill
                           sizes="48px"
                           className="object-contain p-0.5"
                        />
                     ) : null}
                  </span>
                  <span className="min-w-0 flex-1">
                     <span className="line-clamp-1 text-xs font-medium text-foreground">
                        {product.title}
                     </span>
                     {product.brand ? (
                        <span className="mt-0.5 block text-[10px] text-muted-foreground">
                           {product.brand}
                        </span>
                     ) : null}
                  </span>
               </button>
            )
         })}

         {!loading && trimmed.length >= 2 ? (
            <button
               id={optionId(showAllIndex)}
               type="button"
               role="option"
               aria-selected={activeIndex === showAllIndex}
               onMouseDown={(event) => {
                  event.preventDefault()
                  onSelectQuery()
               }}
               onMouseEnter={() => {
                  onHover(showAllIndex)
               }}
               className={cn(
                  'mt-1 flex w-full items-center justify-between gap-2 rounded-xl border-t border-border p-2.5 text-xs font-bold text-digikala transition-colors',
                  activeIndex === showAllIndex ? 'bg-digikala-soft' : 'hover:bg-secondary'
               )}
            >
               <span className="line-clamp-1">
                  {showAllLabel.replace('{query}', trimmed)}
               </span>
               <ArrowLeftIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
         ) : null}
      </div>
   )
}

'use client'

import { cn } from '@/lib/utils'
import { SearchIcon, XIcon } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import {
   useCallback,
   useEffect,
   useId,
   useRef,
   useState,
} from 'react'
import {
   SearchSuggestions,
   type SuggestProduct,
   type SuggestResults,
} from './search-suggestions'

const EMPTY_RESULTS: SuggestResults = { products: [], suggestions: [] }
const DEBOUNCE_MS = 300

/**
 * Header search: 300ms-debounced autocomplete against
 * `/api/products/suggest`, full keyboard support (ArrowUp/ArrowDown/Enter,
 * Escape), an anchored listbox on desktop and a full-screen overlay on
 * mobile (<lg).
 */
export function SearchBar({ className }: Readonly<{ className?: string }>) {
   const t = useTranslations('searchBar')
   const router = useRouter()
   const listboxId = useId()
   const optionId = useCallback(
      (index: number) => `${listboxId}-option-${index}`,
      [listboxId]
   )
   const overlayOptionId = useCallback(
      (index: number) => `${listboxId}-overlay-option-${index}`,
      [listboxId]
   )
   const overlayListboxId = `${listboxId}-overlay`

   const [query, setQuery] = useState('')
   const [results, setResults] = useState<SuggestResults>(EMPTY_RESULTS)
   const [loading, setLoading] = useState(false)
   const [open, setOpen] = useState(false)
   const [activeIndex, setActiveIndex] = useState(-1)
   const [overlayOpen, setOverlayOpen] = useState(false)
   const rootRef = useRef<HTMLDivElement>(null)
   const inputRef = useRef<HTMLInputElement>(null)
   const overlayInputRef = useRef<HTMLInputElement>(null)

   const optionCount = results.products.length + 1 /* the «show all» row */

   /* Debounced fetch with cancellation of the previous in-flight request. */
   useEffect(() => {
      const trimmed = query.trim()
      if (trimmed.length < 2) {
         setResults(EMPTY_RESULTS)
         setLoading(false)
         setActiveIndex(-1)
         return
      }

      setLoading(true)
      const controller = new AbortController()
      const timer = globalThis.setTimeout(() => {
         fetch(`/api/products/suggest?q=${encodeURIComponent(trimmed)}`, {
            signal: controller.signal,
            cache: 'no-store',
         })
            .then((response) =>
               response.ok ? response.json() : EMPTY_RESULTS
            )
            .then((body: SuggestResults) => {
               setResults({
                  products: Array.isArray(body.products) ? body.products : [],
                  suggestions: Array.isArray(body.suggestions)
                     ? body.suggestions
                     : [],
               })
               setActiveIndex(-1)
               setLoading(false)
            })
            .catch((error: unknown) => {
               if (
                  error instanceof DOMException &&
                  error.name === 'AbortError'
               ) {
                  return
               }
               setResults(EMPTY_RESULTS)
               setLoading(false)
            })
      }, DEBOUNCE_MS)

      return () => {
         controller.abort()
         globalThis.clearTimeout(timer)
      }
   }, [query])

   /* Close the anchored listbox on outside click. */
   useEffect(() => {
      if (!open) return
      function onPointerDown(event: PointerEvent) {
         if (
            rootRef.current &&
            !rootRef.current.contains(event.target as Node)
         ) {
            setOpen(false)
         }
      }
      globalThis.addEventListener('pointerdown', onPointerDown)
      return () => {
         globalThis.removeEventListener('pointerdown', onPointerDown)
      }
   }, [open])

   /* Autofocus the overlay input when it opens; lock body scroll. */
   useEffect(() => {
      if (!overlayOpen) return
      overlayInputRef.current?.focus()
      const previous = document.body.style.overflow
      document.body.style.overflow = 'hidden'
      return () => {
         document.body.style.overflow = previous
      }
   }, [overlayOpen])

   const closeOverlay = useCallback(() => {
      setOverlayOpen(false)
   }, [])

   const goToSearch = useCallback(
      (value: string) => {
         const trimmed = value.trim()
         /* Every caller guarantees a non-empty trimmed query (the enter guard
            and the `query.trim().length >= 2` render gate). */
         setOpen(false)
         setOverlayOpen(false)
         router.push(`/products?q=${encodeURIComponent(trimmed)}`)
      },
      [router]
   )

   const goToProduct = useCallback(
      (product: SuggestProduct) => {
         setOpen(false)
         setOverlayOpen(false)
         router.push(`/products/${product.id}`)
      },
      [router]
   )

   function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
      if (event.key === 'ArrowDown') {
         event.preventDefault()
         setOpen(true)
         setActiveIndex((current) => (current + 1) % optionCount)
         return
      }
      if (event.key === 'ArrowUp') {
         event.preventDefault()
         setActiveIndex(
            (current) => (current - 1 + optionCount) % optionCount
         )
         return
      }
      if (event.key === 'Enter') {
         const trimmed = query.trim()
         if (activeIndex >= 0 && activeIndex < results.products.length) {
            event.preventDefault()
            goToProduct(results.products[activeIndex])
            return
         }
         if (activeIndex === results.products.length && activeIndex >= 0) {
            event.preventDefault()
            goToSearch(trimmed)
            return
         }
         if (trimmed) {
            event.preventDefault()
            goToSearch(trimmed)
         }
         return
      }
      if (event.key === 'Escape') {
         setOpen(false)
         setOverlayOpen(false)
         event.currentTarget.blur()
      }
   }

   const suggestions = (
      <SearchSuggestions
         query={query}
         results={results}
         loading={loading}
         activeIndex={activeIndex}
         listboxId={listboxId}
         optionId={optionId}
         onSelectProduct={goToProduct}
         onSelectQuery={() => {
            goToSearch(query)
         }}
         onSelectSuggestion={(suggestion) => {
            setQuery(suggestion)
            setOpen(true)
         }}
         onHover={setActiveIndex}
         showAllLabel={t('showAll', { query: query.trim() })}
         noResultsLabel={t('noResults')}
         suggestionsLabel={t('suggestionsLabel')}
      />
   )

   const input = (
      overlay: boolean,
      controlsId: string,
      activeDescendant: string | undefined,
   ) => (
      <div
         className={cn(
            'relative flex h-11 w-full items-center overflow-hidden rounded-xl border border-border bg-secondary/60 transition focus-within:border-digikala focus-within:bg-card focus-within:ring-2 focus-within:ring-digikala/20'
         )}
      >
         <SearchIcon
            className="pointer-events-none ms-3 h-5 w-5 shrink-0 text-muted-foreground"
            aria-hidden="true"
         />
         <input
            ref={overlay ? overlayInputRef : inputRef}
            type="search"
            role="combobox"
            aria-expanded={open}
            aria-controls={controlsId}
            aria-activedescendant={activeDescendant}
            aria-autocomplete="list"
            aria-label={t('inputAria')}
            autoComplete="off"
            spellCheck={false}
            value={query}
            placeholder={t('placeholder')}
            onChange={(event) => {
               setQuery(event.target.value)
               setOpen(true)
            }}
            onFocus={() => {
               setOpen(true)
            }}
            onKeyDown={onKeyDown}
            className="h-full w-full bg-transparent px-2 text-sm text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
         />
         {query ? (
            <button
               type="button"
               aria-label={t('clear')}
               onMouseDown={(event) => {
                  event.preventDefault()
                  setQuery('')
                  setActiveIndex(-1)
               }}
               className="me-2 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-secondary hover:text-foreground"
            >
               <XIcon className="h-4 w-4" aria-hidden="true" />
            </button>
         ) : null}
      </div>
   )

   return (
      <>
         {/* Desktop / tablet bar */}
         <div ref={rootRef} className={cn('relative hidden h-full items-center md:flex', className)}>
            <div className="relative w-full">
               {input(
                  false,
                  listboxId,
                  activeIndex >= 0 ? optionId(activeIndex) : undefined,
               )}
               {open && query.trim().length >= 2 ? suggestions : null}
            </div>
         </div>

         {/* Mobile trigger */}
         <button
            type="button"
            aria-label={t('inputAria')}
            onClick={() => {
               setOverlayOpen(true)
            }}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-foreground transition hover:bg-secondary md:hidden"
         >
            <SearchIcon className="h-6 w-6" aria-hidden="true" />
         </button>

         {/* Mobile full-screen overlay */}
         {overlayOpen ? (
            <div
               role="dialog"
               aria-modal="true"
               aria-label={t('inputAria')}
               className="fixed inset-0 z-50 flex flex-col bg-background"
            >
               <div className="flex h-14 items-center gap-2 border-b border-border px-3">
                  <div className="relative flex-1">
                     {input(
                        true,
                        overlayListboxId,
                        activeIndex >= 0 ? overlayOptionId(activeIndex) : undefined,
                     )}
                  </div>
                  <button
                     type="button"
                     aria-label={t('close')}
                     onClick={closeOverlay}
                     className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-foreground transition hover:bg-secondary"
                  >
                     <XIcon className="h-6 w-6" aria-hidden="true" />
                  </button>
               </div>
               <div className="relative flex-1 overflow-y-auto p-3">
                  {query.trim().length >= 2 ? (
                     <div className="relative">
                        {/* The listbox is anchored statically inside the overlay */}
                        <SearchSuggestions
                           query={query}
                           results={results}
                           loading={loading}
                           activeIndex={activeIndex}
                           listboxId={overlayListboxId}
                           optionId={overlayOptionId}
                           onSelectProduct={goToProduct}
                           onSelectQuery={() => {
                              goToSearch(query)
                           }}
                           onSelectSuggestion={(suggestion) => {
                              setQuery(suggestion)
                           }}
                           onHover={setActiveIndex}
                           showAllLabel={t('showAll', { query: query.trim() })}
                           noResultsLabel={t('noResults')}
                           suggestionsLabel={t('suggestionsLabel')}
                           anchored={false}
                           className="rounded-none border-0 bg-transparent p-0 shadow-none"
                        />
                     </div>
                  ) : (
                     <p className="p-6 text-center text-xs text-muted-foreground">
                        {t('hint')}
                     </p>
                  )}
               </div>
            </div>
         ) : null}
      </>
   )
}

import {
   activeFilterChips,
   hasHiddenFacetValues,
   visibleFacetValues,
} from '@/lib/facet-display'
import { toggleFacetValue } from '@/lib/product-filters'
import type { AttributeFacet } from '@/lib/product-filters'
import { cn } from '@/lib/utils'
import Link from 'next/link'
import type { CSSProperties } from 'react'

/**
 * Faceted specification filters for the products listing (رنگ, حافظه, …).
 *
 * Server-rendered links — no client JavaScript: tapping a chip re-navigates
 * `/products` with its `attr.<key>` value added or removed and `page` reset.
 * Collapsing is a `?facets=` parameter for the same reason: a shopper on a slow
 * connection taps «بیشتر» and gets the longer list, instead of waiting for a
 * component to hydrate.
 *
 * Translated labels arrive pre-resolved from the page so this stays a
 * synchronous Server Component (the page already awaits `getTranslations`).
 */
export function AttributeFacets({
   facets,
   query,
   baseQuery,
   expandedKeys,
   labels,
}: Readonly<{
   facets: AttributeFacet[]
   query: string
   baseQuery: string
   /** Facets whose «بیشتر» was pressed, from `?facets=color,storage`. */
   expandedKeys: string[]
   labels: {
      title: string
      clear: string
      yes: string
      no: string
      more: string
      less: string
      activeFilters: string
      remove: string
   }
}>) {
   if (facets.length === 0) return null

   const hasActive = facets.some((facet) =>
      facet.values.some((value) => value.active)
   )

   const facetHref = (key: string, value: string) => {
      const next = toggleFacetValue(query, key, value)

      return next ? `/products?${next}` : '/products'
   }

   /** «بیشتر»/«کمتر»: toggle one key in `?facets=`, keeping the filters. */
   const expandHref = (facetKey: string, expanded: boolean) => {
      const keys = new Set(expandedKeys)

      if (expanded) keys.add(facetKey)
      else keys.delete(facetKey)

      const params = new URLSearchParams(query)

      if (keys.size > 0) params.set('facets', [...keys].join(','))
      else params.delete('facets')

      const next = params.toString()

      return next ? `/products?${next}` : '/products'
   }

   const chips = activeFilterChips(facets, (key, value) =>
      toggleFacetValue(query, key, value)
   )

   return (
      <section aria-label={labels.title} className="mb-5 space-y-3">
         <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold">{labels.title}</h2>
            {hasActive ? (
               <Link
                  href={baseQuery ? `/products?${baseQuery}` : '/products'}
                  className="text-sm text-muted-foreground transition-colors hover:text-foreground"
               >
                  {labels.clear}
               </Link>
            ) : null}
         </div>

         {/* What is in force, each chip removable on its own. Not decoration:
            on a phone the facet list is behind a sheet, so without these the
            shopper cannot see *what* they filtered by without opening it. */}
         {chips.length > 0 ? (
            <ul
               aria-label={labels.activeFilters}
               className="flex flex-wrap items-center gap-1.5"
            >
               {chips.map((chip) => (
                  <li key={`${chip.key}:${chip.value}`}>
                     <Link
                        href={chip.removeHref}
                        aria-label={`${labels.remove}: ${chip.label}`}
                        className="inline-flex h-7 items-center gap-1 rounded-full border border-primary bg-primary px-2.5 text-xs text-primary-foreground"
                     >
                        {chip.label}
                        <span aria-hidden="true">×</span>
                     </Link>
                  </li>
               ))}
            </ul>
         ) : null}

         <div className="flex flex-col gap-1">
            {facets.map((facet) => {
               const expanded = expandedKeys.includes(facet.key)
               const values = visibleFacetValues(facet.values, expanded)
               const canExpand = hasHiddenFacetValues(facet.values)

               return (
                  <details
                     key={facet.definitionId}
                     open
                     className="group border-b border-border py-2 last:border-b-0"
                  >
                     <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium">
                        {facet.name}
                        {/* The collapse arrow, drawn rather than an icon pack:
                           one triangle is not worth a dependency. */}
                        <span
                           aria-hidden="true"
                           className="text-xs text-muted-foreground transition-transform group-open:rotate-180"
                        >
                           ▾
                        </span>
                     </summary>

                     <div className="mt-2 flex flex-wrap items-center gap-2">
                        {values.map((value) => {
                           const booleanLabel =
                              value.value === 'true' ? labels.yes : labels.no
                           const label =
                              facet.type === 'BOOLEAN'
                                 ? booleanLabel
                                 : value.label

                           return (
                              <Link
                                 key={value.value}
                                 href={facetHref(facet.key, value.value)}
                                 aria-pressed={value.active}
                                 className={cn(
                                    'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors',
                                    value.active
                                       ? 'border-primary bg-primary text-primary-foreground'
                                       : 'border-border bg-background hover:bg-muted'
                                 )}
                              >
                                 {value.hex ? (
                                    <span
                                       aria-hidden="true"
                                       className="h-3.5 w-3.5 shrink-0 rounded-full bg-(--swatch) ring-1 ring-inset ring-black/10"
                                       style={
                                          {
                                             '--swatch': value.hex,
                                          } as CSSProperties
                                       }
                                    />
                                 ) : null}
                                 <span>{label}</span>
                                 <span
                                    className={cn(
                                       'text-xs',
                                       value.active
                                          ? undefined
                                          : 'text-muted-foreground'
                                    )}
                                 >
                                    {value.count.toLocaleString('fa-IR')}
                                 </span>
                              </Link>
                           )
                        })}

                        {canExpand ? (
                           <Link
                              href={expandHref(facet.key, !expanded)}
                              className="text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
                           >
                              {expanded ? labels.less : labels.more}
                           </Link>
                        ) : null}
                     </div>
                  </details>
               )
            })}
         </div>
      </section>
   )
}

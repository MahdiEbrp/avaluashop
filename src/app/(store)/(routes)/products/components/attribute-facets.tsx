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
 * `query` is the current listing query (attribute params included, used for
 * toggling); `baseQuery` drops them (used by the «حذف فیلترها» link).
 *
 * Translated labels arrive pre-resolved from the page so this stays a
 * synchronous Server Component (the page already awaits `getTranslations`).
 */
export function AttributeFacets({
   facets,
   query,
   baseQuery,
   labels,
}: Readonly<{
   facets: AttributeFacet[]
   query: string
   baseQuery: string
   labels: { title: string; clear: string; yes: string; no: string }
}>) {
   if (facets.length === 0) return null
   const hasActive = facets.some((facet) =>
      facet.values.some((value) => value.active)
   )

   const facetHref = (key: string, value: string) => {
      const next = toggleFacetValue(query, key, value)
      return next ? `/products?${next}` : '/products'
   }

   return (
      <section
         aria-label={labels.title}
         className="mb-5 rounded-2xl border border-border bg-card p-4"
      >
         <div className="mb-3 flex items-center justify-between gap-3">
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
         <div className="flex flex-col gap-3">
            {facets.map((facet) => (
               <div
                  key={facet.definitionId}
                  className="flex flex-wrap items-center gap-2"
               >
                  <span className="text-sm font-medium">{facet.name}</span>
                  {facet.values.map((value) => {
                     const booleanLabel =
                        value.value === 'true' ? labels.yes : labels.no
                     const label =
                        facet.type === 'BOOLEAN' ? booleanLabel : value.label
                     return (
                        <Link
                           key={value.value}
                           href={facetHref(facet.key, value.value)}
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
                                    { '--swatch': value.hex } as CSSProperties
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
               </div>
            ))}
         </div>
      </section>
   )
}

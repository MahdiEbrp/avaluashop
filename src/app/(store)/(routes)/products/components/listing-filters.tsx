import { activeFilterCount } from '@/lib/facet-display'
import type { AttributeFacet, NumericFacet } from '@/lib/product-filters'
import { AttributeFacets } from './attribute-facets'
import { NumericFacets } from './numeric-facets'

interface ListingFiltersProps {
   facets: AttributeFacet[]
   numericFacets: NumericFacet[]
   query: string
   baseQuery: string
   expandedKeys: string[]
   impossibleRange: boolean
   labels: {
      facetTitle: string
      clearFacets: string
      yes: string
      no: string
      more: string
      less: string
      activeFilters: string
      remove: string
      rangeTitle: string
      rangeInvalid: string
      rangeMin: string
      rangeMax: string
      rangeApply: string
      rangeUnitHint: string
   }
}

/**
 * Both filter groups — attribute facets and numeric ranges — as one block.
 *
 * Extracted from the page so the page can render it twice without repeating
 * forty lines: mobile puts it behind a `<details>` sheet, desktop in a sticky
 * column. The copy is identical in both, which is the point.
 */
export function ListingFilters({
   facets,
   numericFacets,
   query,
   baseQuery,
   expandedKeys,
   impossibleRange,
   labels,
}: Readonly<ListingFiltersProps>) {
   return (
      <>
         <AttributeFacets
            facets={facets}
            query={query}
            baseQuery={baseQuery}
            expandedKeys={expandedKeys}
            labels={{
               title: labels.facetTitle,
               clear: labels.clearFacets,
               yes: labels.yes,
               no: labels.no,
               more: labels.more,
               less: labels.less,
               activeFilters: labels.activeFilters,
               remove: labels.remove,
            }}
         />
         {numericFacets.length > 0 ? (
            <section
               aria-label={labels.rangeTitle}
               className="mb-5 rounded-2xl border border-border bg-card p-4"
            >
               <h2 className="mb-3 text-sm font-semibold">
                  {labels.rangeTitle}
               </h2>
               {impossibleRange ? (
                  <p role="alert" className="mb-3 text-sm text-destructive">
                     {labels.rangeInvalid}
                  </p>
               ) : null}
               <NumericFacets
                  facets={numericFacets}
                  labels={{
                     min: labels.rangeMin,
                     max: labels.rangeMax,
                     apply: labels.rangeApply,
                     unitHint: labels.rangeUnitHint,
                  }}
               />
            </section>
         ) : null}
      </>
   )
}

/** The count shown beside «فیلترها» on the phone sheet's summary. */
export function filterBadge(facets: AttributeFacet[]): string {
   return activeFilterCount(facets).toLocaleString('fa-IR')
}

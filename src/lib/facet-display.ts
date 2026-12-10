import type { AttributeFacet, AttributeFacetValue } from './product-filters'

/** How many values a collapsed facet shows before «بیشتر». */
export const FACET_COLLAPSED_COUNT = 6

/**
 * The values a facet should show, in display order.
 *
 * Three rules, and each one is a complaint a shopper can make:
 *
 *   1. **Zero counts are hidden** — a chip that yields no products is a dead
 *      end. A selected zero-count chip is the exception: it is the shopper's
 *      own current filter, so hiding it would leave them unable to see or
 *      remove it.
 *   2. **Active values come first** — after a re-render the shopper is looking
 *      for what they just clicked, which may have been the eleventh chip.
 *   3. **Collapsed to six**, with the rest behind «بیشتر» (`expanded`).
 *
 * A facet whose active values alone exceed the limit stays expanded: collapsing
 * would hide one of the shopper's own choices.
 */
export function visibleFacetValues(
   values: AttributeFacetValue[],
   expanded: boolean
): AttributeFacetValue[] {
   const shown = values.filter((value) => value.count > 0 || value.active)
   /* `toSorted` is stable, so equal ranks keep the server's order — which is
      the definition's `sortOrder`, not insertion order. */
   const ordered = shown.toSorted(
      (left, right) => Number(right.active) - Number(left.active)
   )

   if (expanded) return ordered

   const activeCount = ordered.filter((value) => value.active).length

   return ordered.slice(0, Math.max(FACET_COLLAPSED_COUNT, activeCount))
}

/**
 * Whether the facet has more values than the collapsed limit — i.e. whether
 * «بیشتر»/«کمتر» is worth rendering at all.
 *
 * Deliberately *not* «is something hidden right now»: once expanded nothing is
 * hidden, and asking that question made «کمتر» disappear the moment it was the
 * only way back. A facet with nine values shows «بیشتر» collapsed and «کمتر»
 * expanded, and its collapse state lives in the URL.
 */
export function hasHiddenFacetValues(
   values: AttributeFacetValue[]
): boolean {
   const relevant = values.filter(
      (value) => value.count > 0 || value.active
   ).length
   /* Every selected value is always shown, so collapsing removes something
      only when there are more values than the limit *and* more than the
      selected count. */
   const activeCount = values.filter((value) => value.active).length

   return relevant > Math.max(FACET_COLLAPSED_COUNT, activeCount)
}

/** A one-line summary of the filters in force, for the mobile sheet's button. */
export interface ActiveFilterChip {
   key: string
   value: string
   /** «رنگ: مشکی» — the definition's name and the value's label. */
   label: string
   /** The query string with this one filter removed. */
   removeHref: string
}

/**
 * The chips above the results: one per active value, each linking to the same
 * listing with that value removed.
 *
 * Built from the facets rather than from the raw query so the label is the
 * human one («مشکی», not `black`) and so a value that no longer exists in the
 * catalogue cannot appear as a chip that removes nothing.
 */
export function activeFilterChips(
   facets: AttributeFacet[],
   queryWithoutValue: (key: string, value: string) => string
): ActiveFilterChip[] {
   const chips: ActiveFilterChip[] = []

   for (const facet of facets) {
      for (const value of facet.values) {
         if (!value.active) continue

         const next = queryWithoutValue(facet.key, value.value)

         chips.push({
            key: facet.key,
            value: value.value,
            label: `${facet.name}: ${value.label}`,
            removeHref: next === '' ? '/products' : `/products?${next}`,
         })
      }
   }

   return chips
}

/** How many values are selected across every facet — the sheet's badge. */
export function activeFilterCount(facets: AttributeFacet[]): number {
   let count = 0

   for (const facet of facets) {
      for (const value of facet.values) {
         if (value.active) count += 1
      }
   }

   return count
}

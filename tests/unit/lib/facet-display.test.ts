import {
   FACET_COLLAPSED_COUNT,
   activeFilterChips,
   activeFilterCount,
   hasHiddenFacetValues,
   visibleFacetValues,
} from '@/lib/facet-display'
import type { AttributeFacet, AttributeFacetValue } from '@/lib/product-filters'

const value = (
   name: string,
   count: number,
   active = false
): AttributeFacetValue => ({
   value: name,
   label: name,
   count,
   active,
})

const facet = (overrides: Partial<AttributeFacet> = {}): AttributeFacet => ({
   definitionId: 'd-color',
   key: 'color',
   name: 'رنگ',
   type: 'SINGLE_SELECT',
   values: [],
   ...overrides,
})

const many = Array.from({ length: 10 }, (_, index) =>
   value(`v${index + 1}`, 10 - index)
)

describe('visibleFacetValues', () => {
   it('collapses to six', () => {
      expect(visibleFacetValues(many, false)).toHaveLength(
         FACET_COLLAPSED_COUNT
      )
   })

   it('shows everything when expanded', () => {
      expect(visibleFacetValues(many, true)).toHaveLength(10)
   })

   it('hides a zero-count value', () => {
      /* A chip that yields no products is a dead end. */
      const values = [value('a', 3), value('b', 0)]

      expect(visibleFacetValues(values, true).map((v) => v.value)).toEqual(['a'])
   })

   it('keeps a zero-count value the shopper has selected', () => {
      /* It is their own filter; hiding it would leave them unable to remove
         it from the panel. */
      const values = [value('a', 3), value('b', 0, true)]

      expect(visibleFacetValues(values, true).map((v) => v.value)).toEqual([
         'b',
         'a',
      ])
   })

   it('puts an active value first', () => {
      const values = [
         value('a', 9),
         value('b', 8),
         value('c', 0, true),
      ]

      expect(visibleFacetValues(values, false)[0].value).toBe('c')
   })

   it('keeps every active value even past the limit', () => {
      /* Seven selected values and a six-chip limit: collapsing would hide one
         of the shopper's own choices. */
      const values = [
         ...Array.from({ length: 7 }, (_, index) =>
            value(`on${index}`, 1, true)
         ),
         ...Array.from({ length: 5 }, (_, index) => value(`off${index}`, 2)),
      ]

      const shown = visibleFacetValues(values, false)

      expect(shown.filter((v) => v.active)).toHaveLength(7)
      expect(shown.length).toBeGreaterThanOrEqual(7)
   })

   it('keeps the server order among equally-ranked values', () => {
      /* `sortOrder` from the definition, not insertion order of the query. */
      expect(
         visibleFacetValues([value('a', 1), value('b', 1), value('c', 1)], true)
            .map((v) => v.value)
      ).toEqual(['a', 'b', 'c'])
   })

   it('returns nothing for a facet with no values', () => {
      expect(visibleFacetValues([], false)).toEqual([])
   })
})

describe('hasHiddenFacetValues', () => {
   it('says yes when a collapsed list would cut values', () => {
      expect(hasHiddenFacetValues(many)).toBe(true)
   })

   it('says yes for an expanded list too, so «کمتر» exists to undo it', () => {
      /* Asking «is something hidden *now*» made «کمتر» vanish the moment it was
         the only way back. */
      expect(hasHiddenFacetValues(many)).toBe(true)
   })

   it('says no for a short list', () => {
      expect(hasHiddenFacetValues(many.slice(0, 4))).toBe(false)
   })

   it('does not count a hidden zero towards the limit', () => {
      /* Six real values plus one zero: nothing to reveal. */
      expect(hasHiddenFacetValues([...many.slice(0, 6), value('zero', 0)])).toBe(
         false
      )
   })

   it('says no when every value is selected', () => {
      /* Six values, all active: collapsing would hide nothing, so there is no
         «بیشتر» to offer. */
      const all = many.slice(0, 6).map((v) => ({ ...v, active: true }))

      expect(hasHiddenFacetValues(all)).toBe(false)
   })

   it('says no when only selected values exist, however many', () => {
      /* Every one of them renders anyway; collapsing would change nothing. */
      const seven = many.slice(0, 7).map((v) => ({ ...v, active: true }))

      expect(hasHiddenFacetValues(seven)).toBe(false)
   })

   it('says yes when there are more values than the selected count allows', () => {
      /* Seven selected *and* three unselected: «بیشتر» would reveal the three. */
      const values = [
         ...many.slice(0, 7).map((v) => ({ ...v, active: true })),
         value('x', 1),
         value('y', 1),
         value('z', 1),
      ]

      expect(hasHiddenFacetValues(values)).toBe(true)
   })
})

describe('activeFilterChips', () => {
   const facets = [
      facet({
         values: [value('مشکی', 4, true), value('سفید', 2)],
      }),
      facet({
         definitionId: 'd-storage',
         key: 'storage',
         name: 'حافظه',
         values: [value('۱۲۸', 3, true)],
      }),
   ]

   it('makes one chip per active value', () => {
      expect(activeFilterChips(facets, () => '')).toHaveLength(2)
   })

   it('labels a chip with the definition and the value', () => {
      expect(activeFilterChips(facets, () => '')[0].label).toBe('رنگ: مشکی')
   })

   it('links to the listing without that value', () => {
      const chips = activeFilterChips(
         facets,
         (key, val) => `q=${key}-${val}`
      )

      expect(chips[0].removeHref).toBe('/products?q=color-مشکی')
   })

   it('links to the bare listing when nothing is left', () => {
      /* Query helper returning '' means «this was the last filter». */
      expect(activeFilterChips(facets, () => '')[0].removeHref).toBe(
         '/products'
      )
   })

   it('skips a value that is not active', () => {
      expect(
         activeFilterChips(facets, () => '').map((chip) => chip.value)
      ).not.toContain('سفید')
   })

   it('returns nothing when no filter is set', () => {
      expect(activeFilterChips([facet({ values: [value('a', 3)] })], () => ''))
         .toEqual([])
   })
})

describe('activeFilterCount', () => {
   it('counts across facets', () => {
      const facets = [
         facet({ values: [value('a', 1, true), value('b', 1, true)] }),
         facet({
            definitionId: 'd2',
            key: 'k2',
            values: [value('c', 1, true), value('d', 1)],
         }),
      ]

      expect(activeFilterCount(facets)).toBe(3)
   })

   it('is zero with no filters', () => {
      expect(activeFilterCount([facet({ values: [value('a', 2)] })])).toBe(0)
   })

   it('is zero with no facets', () => {
      expect(activeFilterCount([])).toBe(0)
   })
})

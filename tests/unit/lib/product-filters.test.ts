import {
   buildAttributeFacetClauses,
   groupAttributeFacets,
   listingQuery,
   parseAttributeFilters,
   toggleFacetValue,
} from '@/lib/product-filters'
import type {
   AttributeFacet,
   FacetValueRow,
} from '@/lib/product-filters'

function optionRow(
   productId: string,
   overrides: Partial<FacetValueRow> = {}
): FacetValueRow {
   return {
      productId,
      valueBoolean: null,
      definition: {
         id: 'def-rang',
         key: 'rang',
         name: 'رنگ',
         type: 'SINGLE_SELECT',
      },
      option: {
         id: 'opt-black',
         value: 'black',
         label: 'مشکی',
         colorCode: null,
      },
      ...overrides,
   }
}

function booleanRow(
   productId: string,
   valueBoolean: boolean | null,
   overrides: Partial<FacetValueRow> = {}
): FacetValueRow {
   return {
      productId,
      valueBoolean,
      definition: {
         id: 'def-fast',
         key: 'fast',
         name: 'تحویل سریع',
         type: 'BOOLEAN',
      },
      option: null,
      ...overrides,
   }
}

describe('parseAttributeFilters', () => {
   it('collects attr.* parameters, trimming and deduplicating values', () => {
      expect(
         parseAttributeFilters({
            'attr.rang': ' black ',
            page: '3',
            sort: 'featured',
         })
      ).toEqual({ rang: ['black'] })
      expect(
         parseAttributeFilters({
            'attr.rang': ['black', 'black', ' blue '],
         })
      ).toEqual({ rang: ['black', 'blue'] })
   })

   it('drops non-attr keys, malformed keys and undefined values', () => {
      expect(
         parseAttributeFilters({
            q: 'کیف',
            'attr.': 'x',
            'attr.a b': 'x',
            'attr.a.b': 'x',
            'attr.empty': undefined,
            'attr.blank': ' '.repeat(3),
            [`attr.${'k'.repeat(81)}`]: 'x',
         })
      ).toEqual({})
   })

   it('accepts Persian machine keys', () => {
      expect(parseAttributeFilters({ 'attr.رنگ': 'مشکی' })).toEqual({
         رنگ: ['مشکی'],
      })
   })

   it('caps values per key and drops over-long values', () => {
      const values = Array.from({ length: 32 }, (unused, index) => `v${index}`)
      const parsed = parseAttributeFilters({
         'attr.rang': values,
         'attr.sizes': 'x'.repeat(121),
      })
      expect(parsed.rang).toHaveLength(30)
      expect(parsed.rang?.[29]).toBe('v29')
      expect(parsed.sizes).toBeUndefined()
   })

   it('caps the number of distinct accepted keys', () => {
      // A key whose values are all rejected never consumes a slot, so the
      // cap counts accepted keys only: `bad` comes first and still leaves
      // room for all ten valid ones (the 11th is dropped).
      const raw: Record<string, string | string[] | undefined> = {
         'attr.bad': ' '.repeat(3),
      }
      for (let index = 0; index < 11; index += 1) raw[`attr.k${index}`] = 'a'
      const parsed = parseAttributeFilters(raw)
      expect(Object.keys(parsed)).toHaveLength(10)
      expect(parsed.bad).toBeUndefined()
   })
})

describe('groupAttributeFacets', () => {
   it('counts unique products per option and honours color codes', () => {
      const facets = groupAttributeFacets(
         [
            optionRow('p1'),
            optionRow('p2'),
            optionRow('p2', {
               option: {
                  id: 'opt-blue',
                  value: 'blue',
                  label: 'آبی',
                  colorCode: '#0000ff',
               },
            }),
         ],
         { rang: ['blue'] }
      )
      expect(facets).toHaveLength(1)
      expect(facets[0]).toMatchObject({
         definitionId: 'def-rang',
         key: 'rang',
         name: 'رنگ',
         type: 'SINGLE_SELECT',
      })
      // Values are sorted by Persian label: آبی before مشکی. مشکی counts the
      // two products carrying it; p2 also appears in the blue bucket.
      expect(facets[0]?.values).toEqual([
         {
            value: 'blue',
            label: 'آبی',
            hex: '#0000ff',
            count: 1,
            active: true,
         },
         {
            value: 'black',
            label: 'مشکی',
            hex: undefined,
            count: 2,
            active: false,
         },
      ])
   })

   it('skips option rows without an option and definitions left empty', () => {
      const facets = groupAttributeFacets(
         [
            optionRow('p1', { option: null }),
            booleanRow('p1', null),
         ],
         {}
      )
      expect(facets).toEqual([])
   })

   it('groups boolean rows into yes/no values with unique counts', () => {
      const facets = groupAttributeFacets(
         [
            booleanRow('p1', true),
            booleanRow('p2', true),
            booleanRow('p3', false),
         ],
         { fast: ['true'] }
      )
      expect(facets).toHaveLength(1)
      expect(facets[0]?.type).toBe('BOOLEAN')
      expect(facets[0]?.values).toEqual([
         { value: 'true', label: '', count: 2, active: true },
         { value: 'false', label: '', count: 1, active: false },
      ])
   })

   it('emits only the boolean flags products actually carry', () => {
      const facets = groupAttributeFacets([booleanRow('p1', true)], {})
      expect(facets[0]?.values).toEqual([
         { value: 'true', label: '', count: 1, active: false },
      ])
   })

   it('sorts facets by Persian name regardless of row order', () => {
      const facets = groupAttributeFacets(
         [
            booleanRow('p1', true),
            optionRow('p1', {
               definition: {
                  id: 'def-jens',
                  key: 'jens',
                  name: 'آلب',
                  type: 'SINGLE_SELECT',
               },
            }),
            optionRow('p2', {
               definition: {
                  id: 'def-sazande',
                  key: 'sazande',
                  name: 'بامیز',
                  type: 'SINGLE_SELECT',
               },
            }),
         ],
         {}
      )
      // Persian collation: آلب < بامیز < تحویل سریع, whatever the row order.
      expect(facets.map((facet) => facet.key)).toEqual([
         'jens',
         'sazande',
         'fast',
      ])
   })
})

describe('buildAttributeFacetClauses', () => {
   const facets: AttributeFacet[] = [
      {
         definitionId: 'def-rang',
         key: 'rang',
         name: 'رنگ',
         type: 'COLOR',
         values: [
            { value: 'black', label: 'مشکی', count: 2, active: true },
            { value: 'blue', label: 'آبی', count: 1, active: true },
            { value: 'red', label: 'قرمز', count: 1, active: false },
         ],
      },
      {
         definitionId: 'def-fast',
         key: 'fast',
         name: 'تحویل سریع',
         type: 'BOOLEAN',
         values: [
            { value: 'true', label: '', count: 2, active: false },
            { value: 'false', label: '', count: 1, active: true },
         ],
      },
   ]

   it('ANDs option-based and boolean selections into where clauses', () => {
      expect(
         buildAttributeFacetClauses(
            { rang: ['black', 'blue', 'stale'], fast: ['false'] },
            facets
         )
      ).toEqual([
         {
            attributeValues: {
               some: {
                  definitionId: 'def-rang',
                  option: { value: { in: ['black', 'blue'] } },
               },
            },
         },
         {
            attributeValues: {
               some: {
                  definitionId: 'def-fast',
                  OR: [{ valueBoolean: false }],
               },
            },
         },
      ])
   })

   it('combines both boolean flags into one OR clause', () => {
      expect(
         buildAttributeFacetClauses(
            { fast: ['true', 'false'] },
            facets.map((facet) =>
               facet.key === 'fast'
                  ? {
                       ...facet,
                       values: facet.values.map((value) => ({
                          ...value,
                          active: true,
                       })),
                    }
                  : facet
            )
         )
      ).toEqual([
         {
            attributeValues: {
               some: {
                  definitionId: 'def-fast',
                  OR: [{ valueBoolean: true }, { valueBoolean: false }],
               },
            },
         },
      ])
   })

   it('ignores missing, empty and fully-stale selections', () => {
      // Grouping marks selected values with `active`; a selection whose values
      // do not exist in the current scope leaves every value inactive, so no
      // clause may be built from it.
      const stale: AttributeFacet[] = [
         {
            definitionId: 'def-rang',
            key: 'rang',
            name: 'رنگ',
            type: 'COLOR',
            values: [
               { value: 'black', label: 'مشکی', count: 0, active: false },
            ],
         },
         {
            definitionId: 'def-fast',
            key: 'fast',
            name: 'تحویل سریع',
            type: 'BOOLEAN',
            values: [],
         },
      ]
      expect(buildAttributeFacetClauses({}, stale)).toEqual([])
      expect(buildAttributeFacetClauses({ rang: [] }, stale)).toEqual([])
      expect(buildAttributeFacetClauses({ rang: ['stale'] }, stale)).toEqual([])
      expect(buildAttributeFacetClauses({ fast: ['true'] }, stale)).toEqual([])
      expect(buildAttributeFacetClauses({ unknown: ['x'] }, [])).toEqual([])
   })
})

describe('listingQuery', () => {
   it('emits base filters in fixed order followed by sorted attributes', () => {
      expect(
         listingQuery({
            isAvailable: 'true',
            brand: 'Acme',
            category: 'کیف',
            sort: 'price',
            q: 'کیف',
            attributes: {
               zoom: ['b', 'a'],
               rang: ['black'],
            },
         })
      ).toBe(
         'q=%DA%A9%DB%8C%D9%81&sort=price&category=%DA%A9%DB%8C%D9%81&' +
            'brand=Acme&isAvailable=true&attr.rang=black&attr.zoom=b&attr.zoom=a'
      )
   })

   it('percent-encodes a Persian brand title', () => {
      expect(listingQuery({ brand: 'آوالو' })).toBe(
         'brand=%D8%A2%D9%88%D8%A7%D9%84%D9%88'
      )
   })

   it('returns an empty string for an empty listing', () => {
      expect(listingQuery({})).toBe('')
      expect(listingQuery({ attributes: {} })).toBe('')
   })
})

describe('toggleFacetValue', () => {
   it('adds a missing value while preserving the other filters', () => {
      expect(toggleFacetValue('q=%DA%A9%DB%8C%D9%81&page=2', 'rang', 'blue')).toBe(
         'q=%DA%A9%DB%8C%D9%81&attr.rang=blue'
      )
   })

   it('removes exactly the selected value and keeps its siblings', () => {
      expect(
         toggleFacetValue('attr.rang=black&attr.rang=blue&page=3', 'rang', 'black')
      ).toBe('attr.rang=blue')
      expect(toggleFacetValue('attr.rang=black', 'rang', 'black')).toBe('')
   })
})

import {
   buildAttributeFacetClauses,
   buildNumericFacetClauses,
   groupAttributeFacets,
   groupNumericFacets,
   isImpossibleRange,
   listingQuery,
   parseAttributeFilters,
   parseExpandedFacets,
   parseNumericRanges,
   rangeParamsOf,
   setNumericBound,
   toggleFacetValue,
} from '@/lib/product-filters'
import type {
   AttributeFacet,
   FacetValueRow,
   NumericFacet,
   NumericRange,
   NumericValueRow,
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

   it('includes numeric ranges in sorted key order', () => {
      expect(
         listingQuery({
            q: 'کیف',
            ranges: { weight: { max: 2.5 }, ram: { min: 256, max: 512 } },
         })
      ).toBe(
         'q=%DA%A9%DB%8C%D9%81&min_ram=256&max_ram=512&max_weight=2.5'
      )
      // A range with only one side set emits only that side.
      expect(listingQuery({ ranges: { ram: { min: 256 } } })).toBe(
         'min_ram=256'
      )
      expect(listingQuery({ ranges: { ram: { max: 512 } } })).toBe(
         'max_ram=512'
      )
      // The max side alone, with the min side left wide open.
      expect(listingQuery({ ranges: { ram: { max: 512 } }, sort: 'new' })).toBe(
         'sort=new&max_ram=512'
      )
      expect(listingQuery({ ranges: {} })).toBe('')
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

describe('parseExpandedFacets', () => {
   it('is empty when the parameter is absent or blank', () => {
      /* The parameter is required, so «absent» is the explicit `undefined`
         the page passes when the query key is missing. */
      // eslint-disable-next-line unicorn/no-useless-undefined -- the signature requires the argument
      expect(parseExpandedFacets(undefined)).toEqual([])
      expect(parseExpandedFacets('')).toEqual([])
      expect(parseExpandedFacets(' '.repeat(3))).toEqual([])
   })

   it('splits, trims and de-duplicates the open facets', () => {
      expect(parseExpandedFacets(' rang , zoom,,rang ')).toEqual([
         'rang',
         'zoom',
      ])
   })

   it('keeps a key whose facet has disappeared from the results', () => {
      /* The shopper opened it; when the results widen again it must still be
         open, so unknown keys are kept rather than validated away. */
      expect(parseExpandedFacets('gone,rang')).toEqual(['gone', 'rang'])
   })
})

describe('listingQuery with expanded facets', () => {
   it('writes the open facets as one sorted, comma-joined parameter', () => {
      /* The comma is encoded — this string is a query, not a pretty URL. */
      expect(listingQuery({ expandedFacets: ['zoom', 'rang'] })).toBe(
         'facets=rang%2Czoom'
      )
   })

   it('omits the parameter when nothing is open', () => {
      expect(listingQuery({ expandedFacets: [] })).toBe('')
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

function numericRow(
   productId: string,
   valueNumber: number | null,
   overrides: Partial<NumericValueRow['definition']> = {}
): NumericValueRow {
   return {
      productId,
      valueNumber,
      definition: {
         id: 'def-ram',
         key: 'ram',
         name: 'حافظه',
         unit: 'گیگابایت',
         ...overrides,
      },
   }
}

describe('parseNumericRanges', () => {
   it('reads plain, Persian and grouped digits', () => {
      expect(parseNumericRanges({ min_ram: '1280' })).toEqual({
         ram: { min: 1280 },
      })
      expect(parseNumericRanges({ min_ram: '۱۲۸۰' })).toEqual({
         ram: { min: 1280 },
      })
      // Persian thousands separator and an ASCII comma that groups digits.
      expect(parseNumericRanges({ min_ram: '۱٬۲۸۰' })).toEqual({
         ram: { min: 1280 },
      })
      expect(parseNumericRanges({ min_ram: '1,280' })).toEqual({
         ram: { min: 1280 },
      })
   })

   it('reads a comma as a decimal point when it cannot be grouping', () => {
      // 2,5 is a half; 1,280 is one thousand two hundred.
      expect(parseNumericRanges({ max_weight: '2,5' })).toEqual({
         weight: { max: 2.5 },
      })
      expect(parseNumericRanges({ max_weight: '2,55' })).toEqual({
         weight: { max: 2.55 },
      })
   })

   it('accepts negatives and a bare fraction', () => {
      expect(parseNumericRanges({ min_temp: '-3' })).toEqual({
         temp: { min: -3 },
      })
      expect(parseNumericRanges({ min_temp: '-3.5' })).toEqual({
         temp: { min: -3.5 },
      })
      expect(parseNumericRanges({ min_temp: '.5' })).toEqual({
         temp: { min: 0.5 },
      })
   })

   it('drops malformed, empty and out-of-range bounds', () => {
      expect(parseNumericRanges({ min_ram: 'abc' })).toEqual({})
      expect(parseNumericRanges({ min_ram: '--1' })).toEqual({})
      expect(parseNumericRanges({ min_ram: '1.2.3' })).toEqual({})
      expect(parseNumericRanges({ min_ram: '1e5' })).toEqual({})
      expect(parseNumericRanges({ min_ram: '' })).toEqual({})
      expect(parseNumericRanges({ min_ram: '-' })).toEqual({})
      expect(parseNumericRanges({ min_ram: '.' })).toEqual({})
      expect(parseNumericRanges({ min_ram: '1'.repeat(200) })).toEqual({})
      // INFINITY and absurd magnitudes are outside any real specification.
      expect(parseNumericRanges({ min_ram: '9'.repeat(20) })).toEqual({})
      // The magnitude limit is inclusive; one digit more is rejected.
      expect(parseNumericRanges({ min_ram: '1000000000000000' })).toEqual({
         ram: { min: 1e15 },
      })
      expect(parseNumericRanges({ min_ram: '10000000000000000' })).toEqual({})
   })

   it('handles a negative fraction and stray whitespace', () => {
      expect(parseNumericRanges({ min_temp: '-.5' })).toEqual({
         temp: { min: -0.5 },
      })
      // Whitespace inside a number is stripped before parsing.
      expect(parseNumericRanges({ min_ram: '1 280' })).toEqual({
         ram: { min: 1280 },
      })
      expect(parseNumericRanges({ min_temp: '-.' })).toEqual({})
      expect(parseNumericRanges({ min_temp: '-abc' })).toEqual({})
      expect(parseNumericRanges({ min_temp: ' '.repeat(3) })).toEqual({})
   })

   it('merges both sides of one key regardless of parameter order', () => {
      expect(parseNumericRanges({ min_ram: '1', max_ram: '9' })).toEqual({
         ram: { min: 1, max: 9 },
      })
      expect(parseNumericRanges({ max_ram: '9', min_ram: '1' })).toEqual({
         ram: { min: 1, max: 9 },
      })
   })

   it('ignores non-range parameters, bad keys and falls back to a later value', () => {
      expect(parseNumericRanges({ page: '2', sort: 'x', min: '1' })).toEqual({})
      expect(parseNumericRanges({ 'min_a b': '1' })).toEqual({})
      // A repeated parameter keeps the first bound that parses.
      expect(parseNumericRanges({ min_ram: ['', '7', '9'] })).toEqual({
         ram: { min: 7 },
      })
      // A missing entry in a repeated parameter is skipped, not fatal.
      const repeated: string[] = ['', '8']
      expect(parseNumericRanges({ min_ram: repeated })).toEqual({
         ram: { min: 8 },
      })
   })

   it('caps the number of distinct keys', () => {
      const raw: Record<string, string> = {}
      for (let index = 0; index < 15; index += 1) raw[`min_k${index}`] = '1'
      expect(Object.keys(parseNumericRanges(raw))).toHaveLength(10)
   })
})

describe('groupNumericFacets', () => {
   it('computes inclusive bounds and attaches the current selection', () => {
      const facets = groupNumericFacets(
         [
            numericRow('p1', 128),
            numericRow('p2', 512),
            numericRow('p3', 256),
         ],
         { ram: { min: 200 } }
      )
      expect(facets).toEqual([
         {
            definitionId: 'def-ram',
            key: 'ram',
            name: 'حافظه',
            unit: 'گیگابایت',
            bounds: { min: 128, max: 512 },
            selected: { min: 200 },
         },
      ])
   })

   it('widens the bounds when a later product is smaller', () => {
      // Rows arrive in arbitrary order, so the running min must move down as
      // well as up; the first row alone must not fix the lower bound.
      const facets = groupNumericFacets(
         [
            numericRow('p1', 512),
            numericRow('p2', 128),
            numericRow('p3', 256),
         ],
         {}
      )
      expect(facets[0]?.bounds).toEqual({ min: 128, max: 512 })
   })

   it('skips null and non-finite values and empty definitions', () => {
      const facets = groupNumericFacets(
         [
            numericRow('p1', null),
            numericRow('p2', Number.NaN),
            numericRow('p3', Number.POSITIVE_INFINITY),
         ],
         {}
      )
      expect(facets).toEqual([])
   })

   it('clamps a selection into the available bounds', () => {
      const rows = [numericRow('p1', 128), numericRow('p2', 512)]
      // A bookmarked range far above what the catalogue offers must not leave
      // the user staring at an empty list with no explanation.
      expect(
         groupNumericFacets(rows, { ram: { min: 4096, max: 9999 } })[0]?.selected
      ).toEqual({ min: 512, max: 512 })
      expect(
         groupNumericFacets(rows, { ram: { min: -50, max: 0 } })[0]?.selected
      ).toEqual({ min: 128, max: 128 })
   })

   it('ignores selections for attributes that are not on screen', () => {
      const facets = groupNumericFacets([numericRow('p1', 128)], {
         other: { min: 1 },
      })
      expect(facets[0]?.selected).toEqual({})
   })

   it('sorts facets by Persian name', () => {
      const facets = groupNumericFacets(
         [
            numericRow('p1', 1, { id: 'def-z', key: 'z', name: 'وزن' }),
            numericRow('p1', 1, { id: 'def-a', key: 'a', name: 'آرشیو' }),
         ],
         {}
      )
      expect(facets.map((facet) => facet.key)).toEqual(['a', 'z'])
   })
})

describe('isImpossibleRange', () => {
   it('flags only a backwards range', () => {
      expect(isImpossibleRange({ min: 5, max: 1 })).toBe(true)
      expect(isImpossibleRange({ min: 1, max: 5 })).toBe(false)
      expect(isImpossibleRange({ min: 5 })).toBe(false)
      expect(isImpossibleRange({ max: 5 })).toBe(false)
      expect(isImpossibleRange({})).toBe(false)
      const absent: NumericRange | undefined = undefined
      expect(isImpossibleRange(absent)).toBe(false)
   })
})

describe('buildNumericFacetClauses', () => {
   const facet: NumericFacet = {
      definitionId: 'def-ram',
      key: 'ram',
      name: 'حافظه',
      unit: 'گیگابایت',
      bounds: { min: 128, max: 1024 },
      selected: {},
   }

   it('emits gte/lte only for the sides that actually narrow the range', () => {
      expect(buildNumericFacetClauses({ ram: { min: 256 } }, [facet])).toEqual([
         {
            attributeValues: {
               some: { definitionId: 'def-ram', valueNumber: { gte: 256 } },
            },
         },
      ])
      expect(buildNumericFacetClauses({ ram: { max: 512 } }, [facet])).toEqual([
         {
            attributeValues: {
               some: { definitionId: 'def-ram', valueNumber: { lte: 512 } },
            },
         },
      ])
      expect(
         buildNumericFacetClauses({ ram: { min: 256, max: 512 } }, [facet])
      ).toEqual([
         {
            attributeValues: {
               some: {
                  definitionId: 'def-ram',
                  valueNumber: { gte: 256, lte: 512 },
               },
            },
         },
      ])
   })

   it('contributes nothing for a whole-span, backward or absent range', () => {
      // Bounds exactly at the extremes mean the user did not narrow anything.
      expect(
         buildNumericFacetClauses({ ram: { min: 128, max: 1024 } }, [facet])
      ).toEqual([])
      expect(
         buildNumericFacetClauses({ ram: { min: 900, max: 100 } }, [facet])
      ).toEqual([])
      expect(buildNumericFacetClauses({ ram: {} }, [facet])).toEqual([])
      expect(buildNumericFacetClauses({}, [facet])).toEqual([])
      expect(buildNumericFacetClauses({ other: { min: 1 } }, [facet])).toEqual([])
   })
})

describe('setNumericBound', () => {
   it('sets, clears and normalises a bound while dropping the page', () => {
      expect(setNumericBound('page=3', 'min', 'ram', '256')).toBe('min_ram=256')
      expect(setNumericBound('min_ram=128&page=2', 'min', 'ram', '')).toBe('')
      expect(setNumericBound('min_ram=128', 'max', 'ram', '512')).toBe(
         'min_ram=128&max_ram=512'
      )
      // Persian digits and a grouped number normalise to a machine value.
      expect(setNumericBound('', 'min', 'ram', '۱٬۲۸۰')).toBe('min_ram=1280')
      // Junk clears the bound rather than writing nonsense.
      expect(setNumericBound('min_ram=128', 'min', 'ram', 'abc')).toBe('')
   })
})

describe('rangeParamsOf', () => {
   it('flattens both sides and omits absent ones', () => {
      expect(
         rangeParamsOf({
            ram: { min: 256, max: 512 },
            weight: { max: 2.5 },
         })
      ).toEqual({ min_ram: '256', max_ram: '512', max_weight: '2.5' })
      expect(rangeParamsOf({})).toEqual({})
   })
})

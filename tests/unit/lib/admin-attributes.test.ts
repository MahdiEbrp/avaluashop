import {
   ATTRIBUTES_PAGE_SIZE,
   buildAttributeWhere,
   buildAttributesPageUrl,
   getAttributeOrderBy,
   hasActiveAttributeFilters,
   NO_GROUP,
   parseAttributesQuery,
   typeChangeBlocker,
   hasOptions,
   supportsOptionColor,
   valueColumnFor,
} from '@/lib/admin/attributes'
import { ATTRIBUTE_TYPES } from '@/lib/attributes'

describe('parseAttributesQuery', () => {
   it('defaults to no filters, the group order and page 1', () => {
      expect(parseAttributesQuery({}, ATTRIBUTE_TYPES)).toEqual({
         q: undefined,
         type: undefined,
         group: undefined,
         status: 'all',
         sort: 'order',
         page: 1,
      })
   })

   it('trims, caps and collapses a blank search', () => {
      expect(parseAttributesQuery({ q: '  وزن  ' }, ATTRIBUTE_TYPES).q).toBe(
         'وزن'
      )
      expect(
         parseAttributesQuery({ q: ' '.repeat(3) }, ATTRIBUTE_TYPES).q
      ).toBeUndefined()
      expect(
         parseAttributesQuery({ q: 'a'.repeat(150) }, ATTRIBUTE_TYPES).q
      ).toHaveLength(100)
   })

   it('keeps a known type and drops an unknown one', () => {
      expect(
         parseAttributesQuery({ type: 'COLOR' }, ATTRIBUTE_TYPES).type
      ).toBe('COLOR')
      /* A stale bookmark with a retired type opens the list rather than a 400. */
      expect(
         parseAttributesQuery({ type: 'COLOUR' }, ATTRIBUTE_TYPES).type
      ).toBeUndefined()
   })

   it('accepts the no-group sentinel as a real filter', () => {
      expect(
         parseAttributesQuery({ group: NO_GROUP }, ATTRIBUTE_TYPES).group
      ).toBe(NO_GROUP)
      expect(
         parseAttributesQuery({ group: 'g1' }, ATTRIBUTE_TYPES).group
      ).toBe('g1')
      expect(
         parseAttributesQuery({ group: ' '.repeat(3) }, ATTRIBUTE_TYPES).group
      ).toBeUndefined()
   })

   it('falls back for unknown status and sort values', () => {
      const query = parseAttributesQuery(
         { status: 'banana', sort: 'banana' },
         ATTRIBUTE_TYPES
      )

      expect(query.status).toBe('all')
      expect(query.sort).toBe('order')
   })

   it('keeps every known status', () => {
      for (const status of ['active', 'archived', 'required'] as const) {
         expect(
            parseAttributesQuery({ status }, ATTRIBUTE_TYPES).status
         ).toBe(status)
      }
   })

   it('rejects a non-numeric, zero or negative page', () => {
      for (const page of ['0', '-3', 'abc', '']) {
         expect(
            parseAttributesQuery({ page }, ATTRIBUTE_TYPES).page
         ).toBe(1)
      }
      expect(parseAttributesQuery({ page: '4' }, ATTRIBUTE_TYPES).page).toBe(4)
   })
})

describe('buildAttributeWhere', () => {
   const base = parseAttributesQuery({}, ATTRIBUTE_TYPES)

   it('searches both the Persian name and the Latin key', () => {
      const where = buildAttributeWhere({ ...base, q: 'screen' })

      expect(where.OR).toEqual([
         { name: { contains: 'screen', mode: 'insensitive' } },
         { key: { contains: 'screen', mode: 'insensitive' } },
      ])
   })

   it('filters the ungrouped attributes with a null group, not a sentinel', () => {
      expect(buildAttributeWhere({ ...base, group: NO_GROUP }).groupId).toBeNull()
      expect(buildAttributeWhere({ ...base, group: 'g1' }).groupId).toBe('g1')
   })

   it('maps each status to its own field', () => {
      expect(buildAttributeWhere({ ...base, status: 'active' }).isActive).toBe(
         true
      )
      expect(
         buildAttributeWhere({ ...base, status: 'archived' }).isActive
      ).toBe(false)
      expect(
         buildAttributeWhere({ ...base, status: 'required' }).isRequired
      ).toBe(true)
      /* «همه» adds no condition at all. */
      expect(buildAttributeWhere({ ...base, status: 'all' })).toEqual({})
   })

   it('adds nothing when no filter is set', () => {
      expect(buildAttributeWhere(base)).toEqual({})
   })
})

describe('getAttributeOrderBy', () => {
   it('orders by name for the name sort', () => {
      expect(getAttributeOrderBy('name')).toEqual([{ name: 'asc' }])
   })

   it('orders by usage with a stable tie-break', () => {
      /* Without the second key, two attributes with the same count can swap
         places between page 1 and page 2 and one of them disappears. */
      expect(getAttributeOrderBy('usage')).toEqual([
         { values: { _count: 'desc' } },
         { name: 'asc' },
      ])
   })

   it('orders by group for the default sort', () => {
      expect(getAttributeOrderBy('order')).toEqual([
         { groupId: 'asc' },
         { name: 'asc' },
      ])
   })
})

describe('hasActiveAttributeFilters', () => {
   const base = parseAttributesQuery({}, ATTRIBUTE_TYPES)

   it('is false for the pristine query', () => {
      expect(hasActiveAttributeFilters(base)).toBe(false)
   })

   it('is true for each filter, including a non-default sort', () => {
      expect(hasActiveAttributeFilters({ ...base, q: 'x' })).toBe(true)
      expect(hasActiveAttributeFilters({ ...base, type: 'COLOR' })).toBe(true)
      expect(hasActiveAttributeFilters({ ...base, group: 'g1' })).toBe(true)
      expect(hasActiveAttributeFilters({ ...base, status: 'archived' })).toBe(
         true
      )
      expect(hasActiveAttributeFilters({ ...base, sort: 'name' })).toBe(true)
   })
})

describe('buildAttributesPageUrl', () => {
   const base = parseAttributesQuery({}, ATTRIBUTE_TYPES)

   it('omits every default and returns the bare path', () => {
      expect(buildAttributesPageUrl(base)).toBe('/admin/attributes')
   })

   it('carries the filters into the page link', () => {
      const url = buildAttributesPageUrl(
         { ...base, q: 'وزن', group: 'g1' },
         { page: 3 }
      )

      expect(url).toBe(
         `/admin/attributes?q=${encodeURIComponent('وزن')}&group=g1&page=3`
      )
   })

   it('drops the page number when it goes back to 1', () => {
      const url = buildAttributesPageUrl(
         {
            ...base,
            status: 'archived',
            page: 2,
         },
         { page: 1 }
      )

      expect(url).toBe('/admin/attributes?status=archived')
   })
})

describe('typeChangeBlocker', () => {
   it('allows the same type regardless of stored values', () => {
      expect(typeChangeBlocker('TEXT', 'TEXT', 50)).toBe(0)
   })

   it('allows a change while nothing is stored', () => {
      expect(typeChangeBlocker('TEXT', 'NUMBER', 0)).toBe(0)
   })

   it('reports the blocking count once a value exists', () => {
      /* Stored values live in type-specific columns; a retype would strand
         them in a column the new type never reads. */
      expect(typeChangeBlocker('TEXT', 'NUMBER', 7)).toBe(7)
   })
})

describe('type capabilities', () => {
   it('gives an option list to the select and colour types only', () => {
      expect(hasOptions('SINGLE_SELECT')).toBe(true)
      expect(hasOptions('MULTI_SELECT')).toBe(true)
      expect(hasOptions('COLOR')).toBe(true)
      expect(hasOptions('TEXT')).toBe(false)
      expect(hasOptions('NUMBER')).toBe(false)
      expect(hasOptions('BOOLEAN')).toBe(false)
      expect(hasOptions('DATE')).toBe(false)
   })

   it('carries a colour on COLOR options alone', () => {
      expect(supportsOptionColor('COLOR')).toBe(true)
      expect(supportsOptionColor('SINGLE_SELECT')).toBe(false)
   })

   it('names the column each type writes to', () => {
      expect(valueColumnFor('TEXT')).toBe('valueText')
      expect(valueColumnFor('NUMBER')).toBe('valueNumber')
      expect(valueColumnFor('BOOLEAN')).toBe('valueBoolean')
      expect(valueColumnFor('DATE')).toBe('valueDate')
      expect(valueColumnFor('COLOR')).toBe('optionId')
      expect(valueColumnFor('SINGLE_SELECT')).toBe('optionId')
      expect(valueColumnFor('MULTI_SELECT')).toBe('optionId')
   })
})

describe('ATTRIBUTES_PAGE_SIZE', () => {
   it('stays a sane page size for the admin table', () => {
      expect(ATTRIBUTES_PAGE_SIZE).toBeGreaterThan(0)
      expect(ATTRIBUTES_PAGE_SIZE % 5).toBe(0)
   })
})

describe('the edge cases the list page actually reaches', () => {
   it('applies a type filter to the query', () => {
      const where = buildAttributeWhere({
         ...parseAttributesQuery({}, ATTRIBUTE_TYPES),
         type: 'COLOR',
      })

      expect(where.type).toBe('COLOR')
   })

   it('falls back to the group order for an unrecognised sort', () => {
      /* The parser only ever emits a known sort; a direct caller (or a future
         one) gets the same stable order rather than an undefined. */
      expect(getAttributeOrderBy('nope' as never)).toEqual([
         { groupId: 'asc' },
         { name: 'asc' },
      ])
   })

   it('keeps a known sort instead of falling back to the default', () => {
      const query = parseAttributesQuery({ sort: 'usage' }, ATTRIBUTE_TYPES)

      expect(query.sort).toBe('usage')
   })

   it('carries a type and a sort into the page link', () => {
      const url = buildAttributesPageUrl({
         q: undefined,
         type: 'COLOR',
         group: undefined,
         status: 'all',
         sort: 'name',
         page: 1,
      })

      expect(url).toBe('/admin/attributes?type=COLOR&sort=name')
   })
})

import {
   AttributeValueError,
   buildSpecGroups,
   findMissingRequiredAttributes,
   formatAttributeValue,
   isAttributeType,
   isOptionBasedAttribute,
   missingRequiredAttributeNames,
   normalizeAttributeKey,
   normalizeAttributeValue,
   type AttributeDefinitionForValidation,
   type AttributeTypeName,
} from '@/lib/attributes'

const definition = (
   type: AttributeTypeName,
   options: readonly { id: string }[] = []
): AttributeDefinitionForValidation => ({ id: 'def1', type, options })

describe('lib/attributes — types & keys', () => {
   it('recognises option-based types', () => {
      expect(isOptionBasedAttribute('SINGLE_SELECT')).toBe(true)
      expect(isOptionBasedAttribute('MULTI_SELECT')).toBe(true)
      expect(isOptionBasedAttribute('COLOR')).toBe(true)
      expect(isOptionBasedAttribute('TEXT')).toBe(false)
      expect(isOptionBasedAttribute('NUMBER')).toBe(false)
   })

   it('guards unknown type strings', () => {
      expect(isAttributeType('TEXT')).toBe(true)
      expect(isAttributeType('COLOR')).toBe(true)
      expect(isAttributeType('rating')).toBe(false)
      expect(isAttributeType(42)).toBe(false)
      expect(isAttributeType(null)).toBe(false)
   })

   it('derives ASCII keys and de-duplicates them', () => {
      expect(normalizeAttributeKey('Screen Size')).toBe('screen_size')
      expect(normalizeAttributeKey('screen size', ['screen_size'])).toBe(
         'screen_size_2'
      )
      expect(
         normalizeAttributeKey('screen size', [
            'screen_size',
            'screen_size_2',
            'screen_size_3',
         ])
      ).toBe('screen_size_4')
   })

   it('falls back to a generic key for names without slug characters', () => {
      expect(normalizeAttributeKey('!!!')).toBe('attribute')
      expect(normalizeAttributeKey('!!!', ['attribute'])).toBe('attribute_2')
   })

   it('keeps Unicode (Persian) letters in keys', () => {
      expect(normalizeAttributeKey('ظرفیت حافظه')).toBe('ظرفیت_حافظه')
   })
})

describe('lib/attributes — value normalisation', () => {
   it('normalises TEXT values (trimmed, blank → no row)', () => {
      expect(
         normalizeAttributeValue({ definitionId: 'def1', text: ' آلومینیوم ' }, definition('TEXT'))
      ).toEqual([
         {
            definitionId: 'def1',
            valueText: 'آلومینیوم',
            valueNumber: null,
            valueBoolean: null,
            valueDate: null,
            optionId: null,
         },
      ])
      expect(
         normalizeAttributeValue({ definitionId: 'def1', text: ' '.repeat(3) }, definition('TEXT'))
      ).toEqual([])
      expect(normalizeAttributeValue({ definitionId: 'def1' }, definition('TEXT'))).toEqual([])
   })

   it('drops over-long TEXT values instead of storing them', () => {
      expect(
         normalizeAttributeValue(
            { definitionId: 'def1', text: 'x'.repeat(2001) },
            definition('TEXT')
         )
      ).toEqual([])
   })

   it('normalises NUMBER values, accepting Persian-comma decimals', () => {
      expect(
         normalizeAttributeValue({ definitionId: 'def1', number: 12 }, definition('NUMBER'))
      ).toEqual([
         expect.objectContaining({ valueNumber: 12 }),
      ])
      expect(
         normalizeAttributeValue(
            { definitionId: 'def1', number: '6,4' },
            definition('NUMBER')
         )
      ).toEqual([expect.objectContaining({ valueNumber: 6.4 })])
      expect(normalizeAttributeValue({ definitionId: 'def1' }, definition('NUMBER'))).toEqual([])
   })

   it('throws NUMBER_REQUIRED for unparseable numbers', () => {
      expect(() =>
         normalizeAttributeValue(
            { definitionId: 'def1', number: 'abc' },
            definition('NUMBER')
         )
      ).toThrow(AttributeValueError)
      try {
         normalizeAttributeValue(
            { definitionId: 'def1', number: 'abc' },
            definition('NUMBER')
         )
      } catch (error) {
         expect((error as AttributeValueError).code).toBe('NUMBER_REQUIRED')
      }
   })

   it('normalises BOOLEAN values, keeping false distinct from empty', () => {
      expect(
         normalizeAttributeValue({ definitionId: 'def1', boolean: false }, definition('BOOLEAN'))
      ).toEqual([expect.objectContaining({ valueBoolean: false })])
      expect(
         normalizeAttributeValue({ definitionId: 'def1', boolean: true }, definition('BOOLEAN'))
      ).toEqual([expect.objectContaining({ valueBoolean: true })])
      expect(normalizeAttributeValue({ definitionId: 'def1' }, definition('BOOLEAN'))).toEqual([])
   })

   it('normalises DATE values and rejects invalid ones', () => {
      expect(
         normalizeAttributeValue(
            { definitionId: 'def1', date: '2026-01-02' },
            definition('DATE')
         )
      ).toEqual([
         expect.objectContaining({
            valueDate: new Date('2026-01-02'),
         }),
      ])
      expect(normalizeAttributeValue({ definitionId: 'def1' }, definition('DATE'))).toEqual([])
      expect(() =>
         normalizeAttributeValue(
            { definitionId: 'def1', date: 'not-a-date' },
            definition('DATE')
         )
      ).toThrow(AttributeValueError)
   })

   it('normalises SINGLE_SELECT / COLOR to exactly one option row', () => {
      const def = definition('SINGLE_SELECT', [{ id: 'opt1' }, { id: 'opt2' }])
      expect(
         normalizeAttributeValue(
            { definitionId: 'def1', optionIds: [null, 'opt2'] },
            def
         )
      ).toEqual([expect.objectContaining({ optionId: 'opt2' })])
      expect(
         normalizeAttributeValue({ definitionId: 'def1' }, def)
      ).toEqual([])

      const color = definition('COLOR', [{ id: 'black' }])
      expect(
         normalizeAttributeValue(
            { definitionId: 'def1', optionIds: ['black'] },
            color
         )
      ).toEqual([expect.objectContaining({ optionId: 'black' })])
   })

   it('expands MULTI_SELECT into one row per selected option', () => {
      const def = definition('MULTI_SELECT', [
         { id: 'a' },
         { id: 'b' },
         { id: 'c' },
      ])
      const rows = normalizeAttributeValue(
         { definitionId: 'def1', optionIds: ['a', null, 'c'] },
         def
      )
      expect(rows).toHaveLength(2)
      expect(rows.map((row) => row.optionId)).toEqual(['a', 'c'])
      expect(
         normalizeAttributeValue({ definitionId: 'def1', optionIds: [] }, def)
      ).toEqual([])
      /* A missing optionIds key behaves like an empty selection. */
      expect(
         normalizeAttributeValue({ definitionId: 'def1' }, def)
      ).toEqual([])
   })

   it('refuses the same option selected twice in one MULTI_SELECT value', () => {
      const def = definition('MULTI_SELECT', [{ id: 'red' }, { id: 'blue' }])

      /* MULTI_SELECT is one row per option and the table is unique on
         (productId, definitionId, optionId), so a repeated id would insert the
         same pair twice and surface as an opaque 500. It is a bad request, and
         it is reported as one rather than silently collapsed — a client that
         appends instead of replacing would otherwise look like it worked. */
      expect(() =>
         normalizeAttributeValue(
            { definitionId: 'def1', optionIds: ['red', 'red'] },
            def
         )
      ).toThrow(AttributeValueError)

      try {
         normalizeAttributeValue(
            { definitionId: 'def1', optionIds: ['red', 'red'] },
            def
         )
      } catch (error) {
         expect((error as AttributeValueError).code).toBe(
            'DUPLICATE_OPTION_SELECTION'
         )
      }
   })

   it('allows distinct options, blank entries aside, in one MULTI_SELECT value', () => {
      const def = definition('MULTI_SELECT', [{ id: 'red' }, { id: 'blue' }])

      /* The duplicate check runs after blanks are filtered, so a form that
         posts `['red', '', 'blue']` — the shape the wizard produces for an
         untouched row — is not mistaken for a duplicate `''`. */
      const rows = normalizeAttributeValue(
         { definitionId: 'def1', optionIds: ['red', '', 'blue'] },
         def
      )

      expect(rows.map((row) => row.optionId)).toEqual(['red', 'blue'])
   })

   it('refuses options that do not belong to the definition', () => {
      expect(() =>
         normalizeAttributeValue(
            { definitionId: 'def1', optionIds: ['foreign'] },
            definition('SINGLE_SELECT', [{ id: 'mine' }])
         )
      ).toThrow(AttributeValueError)
      try {
         normalizeAttributeValue(
            { definitionId: 'def1', optionIds: ['foreign'] },
            definition('COLOR', [])
         )
      } catch (error) {
         expect((error as AttributeValueError).code).toBe(
            'OPTION_NOT_IN_DEFINITION'
         )
      }
   })

   it('throws UNKNOWN_DEFINITION for a type outside the union', () => {
      expect(() =>
         normalizeAttributeValue(
            { definitionId: 'def1', text: 'x' },
            definition('RATING' as AttributeTypeName)
         )
      ).toThrow(AttributeValueError)
   })
})

describe('lib/attributes — required gate', () => {
   const links = [
      { attributeId: 'a1', name: 'رنگ', isRequired: true, isActive: true },
      { attributeId: 'a2', name: 'سایز', isRequired: true, isActive: true },
      { attributeId: 'a3', name: 'وزن', isRequired: false, isActive: true },
      { attributeId: 'a4', name: 'گارانتی', isRequired: true, isActive: false },
   ]

   it('lists required-but-unfilled attributes by name', () => {
      expect(
         findMissingRequiredAttributes(links, new Set(['a2']))
      ).toEqual(['رنگ'])
      expect(findMissingRequiredAttributes(links, new Set())).toEqual([
         'رنگ',
         'سایز',
      ])
   })

   it('ignores optional and inactive attributes', () => {
      expect(
         findMissingRequiredAttributes(links, new Set(['a1', 'a2']))
      ).toEqual([])
   })
})

const row = (over: Record<string, unknown> = {}) => ({
   valueText: null,
   valueNumber: null,
   valueBoolean: null,
   valueDate: null,
   option: null,
   ...over,
})

describe('lib/attributes — display formatting', () => {

   it('prefers the option label, then text, then number+unit', () => {
      expect(formatAttributeValue(row({ option: { label: 'مشکی' } }))).toBe('مشکی')
      expect(formatAttributeValue(row({ valueText: 'آلومینیوم' }))).toBe('آلومینیوم')
      expect(
         formatAttributeValue(row({ valueNumber: 256 }), { unit: 'گیگابایت' })
      ).toBe('256 گیگابایت')
      expect(formatAttributeValue(row({ valueNumber: 6.4 }))).toBe('6.4')
   })

   it('renders booleans with supplied labels and dates as ISO days', () => {
      expect(
         formatAttributeValue(row({ valueBoolean: true }), {
            booleanLabels: ['بله', 'خیر'],
         })
      ).toBe('بله')
      expect(
         formatAttributeValue(row({ valueBoolean: false }))
      ).toBe('false')
      expect(
         formatAttributeValue(row({ valueDate: new Date('2026-03-05T10:00:00Z') }))
      ).toBe('2026-03-05')
   })

   it('returns null for empty rows and invalid dates', () => {
      expect(formatAttributeValue(row())).toBeNull()
      expect(formatAttributeValue(row({ valueText: '' }))).toBeNull()
      expect(
         formatAttributeValue(row({ valueDate: new Date('nope') }))
      ).toBeNull()
      expect(formatAttributeValue(row({ valueNumber: Number.NaN }))).toBeNull()
   })
})
const specDefinition = (
   key: string,
   name: string,
   extra: { unit?: string | null; showOnProductPage?: boolean } = {}
) => ({
   key,
   name,
   unit: extra.unit ?? null,
   showOnProductPage: extra.showOnProductPage ?? true,
})

const specRow = (
   def: ReturnType<typeof specDefinition>,
   value: Record<string, unknown> = {}
) => ({
   definition: def,
   valueText: null,
   valueNumber: null,
   valueBoolean: null,
   valueDate: null,
   option: null,
   ...value,
})

describe('lib/attributes — spec groups', () => {
   it('groups rows by definition in first-seen order', () => {
      const weight = specDefinition('weight', 'وزن')
      const warranty = specDefinition('warranty', 'گارانتی')

      const groups = buildSpecGroups([
         specRow(weight, { valueText: '250 گرم' }),
         specRow(warranty, { valueText: '۱۸ ماه' }),
         specRow(weight, { option: { label: 'استیل' } }),
      ])

      expect(groups).toEqual([
         {
            title: 'وزن',
            rows: [
               { label: 'وزن', value: '250 گرم' },
               { label: 'وزن', value: 'استیل' },
            ],
         },
         { title: 'گارانتی', rows: [{ label: 'گارانتی', value: '۱۸ ماه' }] },
      ])
   })

   it('drops hidden definitions, empty values and the groups they empty', () => {
      const groups = buildSpecGroups([
         specRow(specDefinition('secret', 'محرمانه', { showOnProductPage: false }), {
            valueText: 'پنهان',
         }),
         specRow(specDefinition('material', 'جنس'), { valueText: '' }),
         specRow(specDefinition('weight', 'وزن', { unit: 'کیلوگرم' }), {
            valueNumber: 1.2,
         }),
      ])

      /* The hidden and the empty-text rows leave no group behind at all. */
      expect(groups).toEqual([
         { title: 'وزن', rows: [{ label: 'وزن', value: '1.2 کیلوگرم' }] },
      ])
   })

   it('renders booleans with the caller labels and dates as ISO days', () => {
      const groups = buildSpecGroups(
         [
            specRow(specDefinition('warranty', 'گارانتی'), { valueBoolean: true }),
            specRow(specDefinition('launch', 'تاریخ عرضه'), {
               valueDate: new Date('2026-03-05T10:00:00Z'),
            }),
         ],
         ['بله', 'خیر']
      )

      expect(groups[0].rows[0].value).toBe('بله')
      expect(groups[1].rows[0].value).toBe('2026-03-05')
   })

   it('returns no groups for an empty catalog', () => {
      expect(buildSpecGroups([])).toEqual([])
   })
})

const requiredDefinition = (
   overrides: Partial<{
      id: string
      name: string
      isRequired: boolean
      isActive: boolean
      categories: { categoryId: string; isRequired: boolean }[]
   }> = {}
) => ({
   id: overrides.id ?? 'd1',
   name: overrides.name ?? 'وزن',
   isRequired: overrides.isRequired ?? false,
   isActive: overrides.isActive ?? true,
   categories: overrides.categories ?? [
      { categoryId: 'c1', isRequired: false },
   ],
})

describe('lib/attributes — missingRequiredAttributeNames', () => {
   it('announces nothing when no definition is required', () => {
      const names = missingRequiredAttributeNames(
         [requiredDefinition()],
         ['c1'],
         new Set()
      )

      expect(names).toEqual([])
   })

   it('lists required definitions missing a value', () => {
      const names = missingRequiredAttributeNames(
         [
            requiredDefinition({ id: 'd1', name: 'وزن' }),
            requiredDefinition({
               id: 'd2',
               name: 'رنگ',
               isRequired: true,
               categories: [{ categoryId: 'c1', isRequired: false }],
            }),
         ],
         ['c1'],
         new Set(['d1'])
      )

      expect(names).toEqual(['رنگ'])
   })

   it('treats a required category link as required', () => {
      const names = missingRequiredAttributeNames(
         [
            requiredDefinition({
               categories: [
                  { categoryId: 'c1', isRequired: false },
                  { categoryId: 'c2', isRequired: true },
               ],
            }),
         ],
         ['c2'],
         new Set()
      )

      expect(names).toEqual(['وزن'])
   })

   it('ignores definitions not linked to a selected category', () => {
      const names = missingRequiredAttributeNames(
         [requiredDefinition({ isRequired: true, categories: [] })],
         ['c1'],
         new Set()
      )

      expect(names).toEqual([])
   })

   it('ignores inactive definitions and filled ids', () => {
      const names = missingRequiredAttributeNames(
         [
            requiredDefinition({ isActive: false, isRequired: true }),
            requiredDefinition({ id: 'd2', name: 'گارانتی', isRequired: true }),
         ],
         ['c1'],
         new Set(['d1', 'd2'])
      )

      expect(names).toEqual([])
   })

   it('announces a doubly-linked definition only once', () => {
      const names = missingRequiredAttributeNames(
         [
            requiredDefinition({
               isRequired: true,
               categories: [
                  { categoryId: 'c1', isRequired: true },
                  { categoryId: 'c2', isRequired: false },
               ],
            }),
         ],
         ['c1', 'c2'],
         new Set()
      )

      expect(names).toEqual(['وزن'])
   })
})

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

/** One NUMBER value, as the normaliser returns it. */
const number = (value: string) =>
   normalizeAttributeValue(
      { definitionId: 'def1', number: value },
      definition('NUMBER')
   )[0]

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

   it('parses a number typed on a Persian keyboard', () => {
      /* The field used to accept `6,4` — a comma an *English* keyboard
         produces — on a form that only a Persian keyboard fills. `٫` is what
         the Persian decimal key emits, and it is not `,`, so every decimal
         typed the normal way was rejected as «عدد نامعتبر». */

      expect(number('۱۲٫۵')).toMatchObject({ valueNumber: 12.5 })
      expect(number('۱۲,۵')).toMatchObject({ valueNumber: 12.5 })
      expect(number('۱۲.۵')).toMatchObject({ valueNumber: 12.5 })
      expect(number('١٢٫٥')).toMatchObject({ valueNumber: 12.5 })
      /* Whole numbers, and the thousands separator a Persian keyboard inserts
         when the field formats as you type. */
      expect(number('۱۲')).toMatchObject({ valueNumber: 12 })
      expect(number('۱٬۲۸۰')).toMatchObject({ valueNumber: 1280 })
   })

   it('still refuses two decimal points', () => {
      /* The comma fix must not turn a typo into a silent truncation: `12.5.3`
         is not «12 and a half», it is a wrong number. */
      expect(() =>
         normalizeAttributeValue(
            { definitionId: 'def1', number: '12.5.3' },
            definition('NUMBER')
         )
      ).toThrow(AttributeValueError)
      expect(() =>
         normalizeAttributeValue(
            { definitionId: 'def1', number: '۱۲٫۵٫۳' },
            definition('NUMBER')
         )
      ).toThrow(AttributeValueError)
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
   extra: {
      unit?: string | null
      showOnProductPage?: boolean
      type?: string
      isActive?: boolean
      group?: { id: string; name: string; sortOrder: number } | null
   } = {}
) => ({
   key,
   name,
   type: extra.type ?? 'TEXT',
   unit: extra.unit ?? null,
   showOnProductPage: extra.showOnProductPage ?? true,
   isActive: extra.isActive ?? true,
   group: extra.group ?? null,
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

const groupOf = (id: string, name: string, sortOrder = 0) => ({
   id,
   name,
   sortOrder,
})

describe('lib/attributes — spec groups', () => {
   it('puts every ungrouped attribute in one «سایر مشخصات» section', () => {
      /* The behaviour the redesign exists to change: twelve ungrouped
         attributes used to render as twelve one-row boxes, each headed with
         the name it repeated in its only row. */
      const rows = Array.from({ length: 12 }, (_, index) =>
         specRow(
            specDefinition(`k${String(index)}`, `ویژگی ${String(index)}`),
            { valueText: `مقدار ${String(index)}` }
         )
      )

      const groups = buildSpecGroups(rows)

      expect(groups).toHaveLength(1)
      expect(groups[0].title).toBe('سایر مشخصات')
      expect(groups[0].rows).toHaveLength(12)
   })

   it('groups by AttributeGroup, ordered by sortOrder', () => {
      const general = groupOf('g1', 'مشخصات کلی', 0)
      const screen = groupOf('g2', 'صفحه‌نمایش', 1)

      const groups = buildSpecGroups([
         specRow(specDefinition('screen_size', 'اندازه', { group: screen }), {
            valueText: '۶.۱ اینچ',
         }),
         specRow(specDefinition('weight', 'وزن', { group: general }), {
            valueText: '۲۵۰ گرم',
         }),
         specRow(specDefinition('color', 'رنگ', { group: general }), {
            valueText: 'مشکی',
         }),
      ])

      /* Three sections become two tables; the rows inside keep their order and
         the sections sort by `sortOrder`, not by first appearance. */
      expect(groups.map((group) => group.title)).toEqual([
         'مشخصات کلی',
         'صفحه‌نمایش',
      ])
      expect(groups[0].rows).toEqual([
         { label: 'وزن', value: '۲۵۰ گرم' },
         { label: 'رنگ', value: 'مشکی' },
      ])
      expect(groups[1].rows).toEqual([{ label: 'اندازه', value: '۶.۱ اینچ' }])
   })

   it('appends the catch-all section after the real groups', () => {
      const groups = buildSpecGroups([
         specRow(specDefinition('weight', 'وزن'), { valueText: '۲۵۰ گرم' }),
         specRow(
            specDefinition('screen', 'صفحه', { group: groupOf('g1', 'نمایش') }),
            { valueText: 'OLED' }
         ),
      ])

      expect(groups.map((group) => group.title)).toEqual(['نمایش', 'سایر مشخصات'])
   })

   it('joins MULTI_SELECT values into one row with the Persian comma', () => {
      const def = specDefinition('features', 'قابلیت‌ها', {
         type: 'MULTI_SELECT',
      })

      const groups = buildSpecGroups([
         specRow(def, { option: { label: 'ضدآب' } }),
         specRow(def, { option: { label: 'ضدضربه' } }),
         specRow(def, { option: { label: 'شارژ سریع' } }),
      ])

      /* One row, not three rows with the same label. */
      expect(groups[0].rows).toEqual([
         { label: 'قابلیت‌ها', value: 'ضدآب، ضدضربه، شارژ سریع' },
      ])
   })

   it('does not repeat a value for a non-multi definition', () => {
      const def = specDefinition('weight', 'وزن', { type: 'TEXT' })

      const groups = buildSpecGroups([
         specRow(def, { valueText: '۲۵۰ گرم' }),
         specRow(def, { valueText: '۳۰۰ گرم' }),
      ])

      /* Duplicate rows for a single-valued definition are a data error; the
         first value is shown rather than a nonsense concatenation. */
      expect(groups[0].rows).toEqual([{ label: 'وزن', value: '۲۵۰ گرم' }])
   })

   it('renders a boolean with the supplied labels', () => {
      const groups = buildSpecGroups(
         [specRow(specDefinition('warranty', 'گارانتی'), { valueBoolean: false })],
         { other: 'سایر مشخصات', booleanLabels: ['بله', 'خیر'] }
      )

      expect(groups[0].rows[0].value).toBe('خیر')
   })

   it('still accepts the bare boolean-label pair as the second argument', () => {
      /* The signature widened from a `[yes, no]` pair to a labelled object.
         The pair has to keep working: it is the older call shape, and a silent
         `undefined` here would print «true»/«false» in a Persian table. */
      const groups = buildSpecGroups(
         [specRow(specDefinition('warranty', 'گارانتی'), { valueBoolean: true })],
         ['آری', 'نه']
      )

      expect(groups).toEqual([
         {
            title: 'سایر مشخصات',
            rows: [{ label: 'گارانتی', value: 'آری' }],
         },
      ])
   })

   it('appends a number’s unit', () => {
      const groups = buildSpecGroups([
         specRow(specDefinition('weight', 'وزن', { unit: 'کیلوگرم' }), {
            valueNumber: 1.2,
         }),
      ])

      expect(groups[0].rows[0].value).toBe('1.2 کیلوگرم')
   })

   it('drops hidden and inactive definitions, and sections they empty', () => {
      const hiddenGroup = groupOf('g-hidden', 'پنهان')
      const groups = buildSpecGroups([
         specRow(
            specDefinition('secret', 'محرمانه', { showOnProductPage: false }),
            { valueText: 'پنهان' }
         ),
         specRow(specDefinition('retired', 'بازنشسته', { isActive: false }), {
            valueText: 'قدیمی',
         }),
         specRow(specDefinition('material', 'جنس'), { valueText: '' }),
         specRow(
            specDefinition('gone', 'رفته', { group: hiddenGroup }),
            { showOnProductPage: false },
         ),
      ])

      /* Every row dropped, so no section survives — including the one whose
         only member was hidden. */
      expect(groups).toEqual([])
   })

   it('keeps a section with rows when its sibling section empties', () => {
      const kept = groupOf('g-kept', 'نگه‌داشته')
      const emptied = groupOf('g-empty', 'خالی')

      const groups = buildSpecGroups([
         specRow(specDefinition('weight', 'وزن', { group: kept }), {
            valueText: '۲۵۰ گرم',
         }),
         specRow(specDefinition('gas', 'گاز', { group: emptied }), {
            showOnProductPage: false,
         }),
      ])

      expect(groups.map((group) => group.title)).toEqual(['نگه‌داشته'])
   })

   it('does not head a section with the name its single row repeats', () => {
      /* An operator can name a group after the one attribute in it. Heading it
         «وزن» and then printing «وزن: ۲۵۰ گرم» underneath is the exact
         redundancy the old per-key grouping produced. */
      const groups = buildSpecGroups([
         specRow(
            specDefinition('weight', 'وزن', { group: groupOf('g1', 'وزن') }),
            { valueText: '۲۵۰ گرم' }
         ),
      ])

      expect(groups).toEqual([
         { title: 'سایر مشخصات', rows: [{ label: 'وزن', value: '۲۵۰ گرم' }] },
      ])
   })

   it('keeps a self-titled section when it holds more than one row', () => {
      /* The rule is about a *single* row repeating its title; a section called
         «وزن» with three weight variants is still usefully titled. */
      const weightGroup = groupOf('g1', 'وزن')
      const groups = buildSpecGroups([
         specRow(specDefinition('w1', 'وزن جعبه', { group: weightGroup }), {
            valueText: '۲۵۰ گرم',
         }),
         specRow(specDefinition('w2', 'وزن دستگاه', { group: weightGroup }), {
            valueText: '۱۸۰ گرم',
         }),
      ])

      expect(groups[0].title).toBe('وزن')
      expect(groups[0].rows).toHaveLength(2)
   })

   it('renders a date as a plain ISO day', () => {
      const groups = buildSpecGroups([
         specRow(specDefinition('launch', 'تاریخ عرضه'), {
            valueDate: new Date('2026-03-05T10:00:00Z'),
         }),
      ])

      expect(groups[0].rows[0].value).toBe('2026-03-05')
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
   it('inherits a parent category’s requirement when the tree is given', () => {
      /* The wizard shows the leaf category; the field is required on its
         parent. Without the tree this would pass and the save would fail. */
      const names = missingRequiredAttributeNames(
         [
            requiredDefinition({
               id: 'd1',
               name: 'وزن',
               isRequired: true,
               categories: [{ categoryId: 'parent', isRequired: true }],
            }),
         ],
         ['child'],
         new Set(),
         {
            nodes: [
               { id: 'parent', parentId: null },
               { id: 'child', parentId: 'parent' },
            ],
         }
      )

      expect(names).toEqual(['وزن'])
   })

   it('counts a global attribute with no category link', () => {
      const names = missingRequiredAttributeNames(
         [
            requiredDefinition({
               id: 'd-g',
               name: 'برند',
               isRequired: true,
               categories: [],
            }),
         ],
         ['child'],
         new Set(),
         {
            nodes: [{ id: 'child', parentId: null }],
            globalIds: ['d-g'],
         }
      )

      expect(names).toEqual(['برند'])
   })

   it('lets the nearest category clear a parent requirement', () => {
      const names = missingRequiredAttributeNames(
         [
            requiredDefinition({
               id: 'd1',
               name: 'وزن',
               isRequired: false,
               categories: [
                  { categoryId: 'parent', isRequired: true },
                  { categoryId: 'child', isRequired: false },
               ],
            }),
         ],
         ['child'],
         new Set(),
         {
            nodes: [
               { id: 'parent', parentId: null },
               { id: 'child', parentId: 'parent' },
            ],
         }
      )

      /* `parent` says required, `child` says optional, and the product is in
         `child` — the more specific statement wins. */
      expect(names).toEqual([])
   })

   it('falls back to direct links when no category tree is supplied', () => {
      /* A caller with only the definitions and the ids must never be *more*
         permissive than the server: it reports what it can see. */
      const names = missingRequiredAttributeNames(
         [
            requiredDefinition({
               id: 'd1',
               name: 'رنگ',
               isRequired: true,
               categories: [{ categoryId: 'c1', isRequired: false }],
            }),
         ],
         ['c1'],
         new Set()
      )

      expect(names).toEqual(['رنگ'])
   })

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

import {
   attributeDraftsFromRows,
   filledAttributeDefinitionIds,
   optionAxesFromOptions,
   toApiAttributeValues,
   toApiOptions,
   toApiVariants,
   variantRowsFromVariants,
} from '@/lib/product-wizard'

describe('lib/product-wizard — hydration', () => {
   it('returns empty drafts for missing stored rows', () => {
      expect(attributeDraftsFromRows()).toEqual([])
      expect(optionAxesFromOptions()).toEqual([])
      expect(variantRowsFromVariants()).toEqual([])
   })

   it('groups stored attribute rows into one draft per definition', () => {
      const drafts = attributeDraftsFromRows([
         {
            definitionId: 'd1',
            valueText: 'ABS',
            valueNumber: null,
            valueBoolean: null,
            valueDate: null,
            option: null,
         },
         {
            definitionId: 'd2',
            valueText: null,
            valueNumber: 0,
            valueBoolean: false,
            valueDate: new Date('2026-01-02T00:00:00.000Z'),
            option: null,
         },
         {
            definitionId: 'd3',
            valueText: null,
            valueNumber: null,
            valueBoolean: null,
            valueDate: null,
            option: { id: 'o1' },
         },
         {
            definitionId: 'd3',
            valueText: null,
            valueNumber: null,
            valueBoolean: null,
            valueDate: null,
            option: { id: 'o2' },
         },
      ])

      expect(drafts).toEqual([
         { definitionId: 'd1', text: 'ABS' },
         {
            definitionId: 'd2',
            number: 0,
            boolean: false,
            date: '2026-01-02',
         },
         { definitionId: 'd3', optionIds: ['o1', 'o2'] },
      ])
   })

   it('maps stored axes, keeping ids and color codes', () => {
      const axes = optionAxesFromOptions([
         {
            id: 'ax1',
            title: 'رنگ',
            values: [
               { id: 'v1', value: 'مشکی', colorCode: '#000000' },
               { id: 'v2', value: 'سفید', colorCode: null },
            ],
         },
      ])

      expect(axes).toEqual([
         {
            id: 'ax1',
            title: 'رنگ',
            values: [
               { id: 'v1', value: 'مشکی', colorCode: '#000000' },
               { id: 'v2', value: 'سفید' },
            ],
         },
      ])
   })

   it('aligns stored variants with the axis order', () => {
      const rows = variantRowsFromVariants(
         [
            { id: 'ax-color', title: 'رنگ', values: [] },
            { id: 'ax-size', title: 'سایز', values: [] },
         ],
         [
            {
               id: 'var1',
               sku: 'SKU-1',
               price: 15_000,
               discount: null,
               stock: 3,
               isAvailable: false,
               optionValues: [
                  {
                     optionValue: {
                        id: 'v1',
                        value: 'مشکی',
                        option: { id: 'ax-color' },
                     },
                  },
                  {
                     optionValue: {
                        id: 'v2',
                        value: 'L',
                        option: { id: 'ax-size' },
                     },
                  },
               ],
            },
         ]
      )

      expect(rows).toEqual([
         {
            id: 'var1',
            values: ['مشکی', 'L'],
            sku: 'SKU-1',
            price: 15_000,
            discount: undefined,
            stock: 3,
            isAvailable: false,
         },
      ])
   })

   it('leaves a gap when a variant does not offer an axis', () => {
      const rows = variantRowsFromVariants(
         [
            { id: 'ax-color', title: 'رنگ', values: [] },
            { id: 'ax-size', title: 'سایز', values: [] },
         ],
         [
            {
               id: 'var1',
               sku: null,
               price: null,
               discount: null,
               stock: 0,
               isAvailable: true,
               optionValues: [
                  {
                     optionValue: {
                        id: 'v1',
                        value: 'مشکی',
                        option: { id: 'ax-color' },
                     },
                  },
               ],
            },
         ]
      )

      expect(rows[0]).toEqual({
         id: 'var1',
         values: ['مشکی', ''],
         sku: undefined,
         price: undefined,
         discount: undefined,
         stock: 0,
         isAvailable: true,
      })
   })
})

describe('lib/product-wizard — submission', () => {
   it('drops empty drafts and normalises kept values', () => {
      const values = toApiAttributeValues([
         { definitionId: 'd1' },
         { definitionId: 'd2', text: '  ABS  ' },
         { definitionId: 'd3', text: ' '.repeat(3) },
         { definitionId: 'd4', number: 0 },
         { definitionId: 'd5', number: Number.NaN },
         { definitionId: 'd6', boolean: false },
         { definitionId: 'd7', date: '2026-01-02' },
         { definitionId: 'd8', optionIds: [] },
         { definitionId: 'd9', optionIds: ['o1', 'o2'] },
      ])

      expect(values).toEqual([
         { definitionId: 'd2', text: 'ABS' },
         { definitionId: 'd4', number: 0 },
         { definitionId: 'd6', boolean: false },
         { definitionId: 'd7', date: '2026-01-02' },
         { definitionId: 'd9', optionIds: ['o1', 'o2'] },
      ])
   })

   it('drops axes without a title or without usable values', () => {
      const options = toApiOptions([
         { title: '', values: [{ value: 'مشکی' }] },
         { title: 'رنگ', values: [{ value: '  ' }, { value: '' }] },
         {
            id: 'ax1',
            title: ' رنگ ',
            values: [
               { id: 'v1', value: ' مشکی ', colorCode: '#101010' },
               { value: '' },
            ],
         },
      ])

      expect(options).toEqual([
         {
            id: 'ax1',
            title: 'رنگ',
            values: [{ id: 'v1', value: 'مشکی', colorCode: '#101010' }],
         },
      ])
   })

   it('returns no variants when no axis survives', () => {
      expect(
         toApiVariants(
            [{ title: '', values: [{ value: 'x' }] }],
            [{ values: ['x'] }]
         )
      ).toEqual([])
      expect(toApiVariants()).toEqual([])
      /* An axis survives but the rows were cleared → no payload rows. */
      expect(
         toApiVariants([{ title: 'رنگ', values: [{ value: 'مشکی' }] }])
      ).toEqual([])
   })

   it('remaps rows onto the surviving axes and skips broken rows', () => {
      const variants = toApiVariants(
         [
            { id: 'ax0', title: 'رنگ', values: [{ id: 'v0', value: 'مشکی' }] },
            { title: '', values: [{ value: 'بی‌نام' }] },
            { id: 'ax2', title: 'سایز', values: [{ id: 'v2', value: 'L' }] },
         ],
         [
            /* aligned with the RAW axes: [مشکی, بی‌نام, L] */
            {
               id: 'var1',
               values: ['مشکی', 'بی‌نام', 'L'],
               sku: ' SKU-1 ',
               price: 15_000,
               discount: 0,
               stock: 3,
               isAvailable: false,
               image: 'https://cdn.example/black-l.jpg',
            },
            /* a gap in the dropped-axis position keeps the row valid */
            { values: ['سفید', '', 'M'], price: -5, discount: -5 },
            /* missing the last axis entirely → skipped */
            { values: ['سفید'] },
            /* every optional field omitted entirely */
            { values: ['قرمز', '', 'XL'], discount: 500 },
         ]
      )

      expect(variants).toEqual([
         {
            id: 'var1',
            values: ['مشکی', 'L'],
            sku: 'SKU-1',
            price: 15_000,
            discount: null,
            stock: 3,
            isAvailable: false,
            image: 'https://cdn.example/black-l.jpg',
         },
         {
            id: null,
            values: ['سفید', 'M'],
            sku: null,
            price: null,
            discount: null,
            stock: 0,
            isAvailable: true,
            image: null,
         },
         {
            id: null,
            values: ['قرمز', 'XL'],
            sku: null,
            price: null,
            discount: 500,
            stock: 0,
            isAvailable: true,
            image: null,
         },
      ])
   })

   it('collects the filled definition ids for the required gate', () => {
      const ids = filledAttributeDefinitionIds([
         { definitionId: 'd1', text: 'ABS' },
         { definitionId: 'd2' },
         { definitionId: 'd3', boolean: false },
      ])

      expect([...ids]).toEqual(['d1', 'd3'])
      expect(filledAttributeDefinitionIds().size).toBe(0)
   })
})

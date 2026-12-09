import {
   applyDraftPatch,
   structureKeyOf,
   withAddedAxisValue,
   withAxisTitle,
   withAxisValue,
   withoutAxis,
   withoutAxisValue,
} from '@/app/admin/(dashboard)/products/[productId]/components/steps/lib/attribute-form-logic'

const axes = () => [
   { title: 'رنگ', values: [{ value: 'مشکی' }, { value: 'سفید' }] },
   { title: 'سایز', values: [{ value: 'S' }] },
]

describe('structureKeyOf', () => {
   it('is the per-axis value counts', () => {
      expect(structureKeyOf(axes())).toBe('2x1')
   })

   it('is empty for no axes', () => {
      expect(structureKeyOf([])).toBe('')
   })

   it('matches when only the titles changed', () => {
      /* The whole point: a rename keeps the cell addresses, so the matrix can
         be refreshed in place and every price override survives. */
      const renamed = axes().map((axis) => ({ ...axis, title: 'تازه' }))

      expect(structureKeyOf(renamed)).toBe(structureKeyOf(axes()))
   })

   it('differs when a value was added', () => {
      const grown = axes()
      grown[0].values.push({ value: 'قرمز' })

      expect(structureKeyOf(grown)).not.toBe(structureKeyOf(axes()))
   })
})

describe('withAxisTitle', () => {
   it('renames only the targeted axis', () => {
      const next = withAxisTitle(axes(), 1, 'اندازه')

      expect(next[1].title).toBe('اندازه')
      expect(next[0].title).toBe('رنگ')
   })

   it('does not mutate the input', () => {
      withAxisTitle(axes(), 0, 'تغییر')

      expect(axes()[0].title).toBe('رنگ')
   })
})

describe('withoutAxis', () => {
   it('removes the axis at the index', () => {
      const next = withoutAxis(axes(), 0)

      expect(next.map((axis) => axis.title)).toEqual(['سایز'])
   })

   it('keeps the other axis’s values intact', () => {
      const next = withoutAxis(axes(), 1)

      expect(next[0].values).toHaveLength(2)
   })
})

describe('withAxisValue', () => {
   it('edits one value in place', () => {
      const next = withAxisValue(axes(), 0, 1, 'کرم')

      expect(next[0].values.map((value) => value.value)).toEqual([
         'مشکی',
         'کرم',
      ])
   })
})

describe('withAddedAxisValue', () => {
   it('appends an empty value to the targeted axis only', () => {
      const next = withAddedAxisValue(axes(), 0)

      expect(next[0].values).toHaveLength(3)
      expect(next[0].values[2].value).toBe('')
      expect(next[1].values).toHaveLength(1)
   })
})

describe('withoutAxisValue', () => {
   it('removes the value at the index', () => {
      const next = withoutAxisValue(axes(), 0, 0)

      expect(next[0].values.map((value) => value.value)).toEqual(['سفید'])
   })
})

describe('applyDraftPatch', () => {
   it('adds a new definition row', () => {
      const next = applyDraftPatch([], 'd1', { text: '۲۵۰ گرم' })

      expect(next).toEqual([{ definitionId: 'd1', text: '۲۵۰ گرم' }])
   })

   it('merges a patch into the existing row', () => {
      const start = [{ definitionId: 'd1', text: '۲۵۰ گرم' }]
      const next = applyDraftPatch(start, 'd1', { number: 250 })

      expect(next[0]).toMatchObject({ text: '۲۵۰ گرم', number: 250 })
   })

   it('drops the row when the last value is cleared', () => {
      const start = [{ definitionId: 'd1', text: '۲۵۰ گرم' }]
      const next = applyDraftPatch(start, 'd1', { text: ' '.repeat(3) })

      /* An attribute with no value has no row at all; storing an empty one
         would make the required gate think the field was answered. */
      expect(next).toEqual([])
   })

   it('keeps a false boolean — it is a real answer', () => {
      const next = applyDraftPatch([], 'd1', { boolean: false })

      expect(next).toEqual([{ definitionId: 'd1', boolean: false }])
   })

   it('ignores a non-finite number', () => {
      const next = applyDraftPatch([], 'd1', { number: Number.NaN })

      expect(next).toEqual([])
   })

   it('keeps a zero number', () => {
      const next = applyDraftPatch([], 'd1', { number: 0 })

      expect(next).toEqual([{ definitionId: 'd1', number: 0 }])
   })

  it('drops an empty option list but keeps a non-empty one', () => {
      expect(applyDraftPatch([], 'd1', { optionIds: [] })).toEqual([])
      expect(applyDraftPatch([], 'd1', { optionIds: ['o1'] })).toEqual([
         { definitionId: 'd1', optionIds: ['o1'] },
      ])
   })

   it('leaves other definitions untouched', () => {
      const start = [
         { definitionId: 'd1', text: 'الف' },
         { definitionId: 'd2', text: 'ب' },
      ]
      const next = applyDraftPatch(start, 'd2', { text: 'ج' })

      expect(next[0]).toEqual(start[0])
      expect(next[1]).toMatchObject({ text: 'ج' })
   })
})

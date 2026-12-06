import {
   type DesiredVariantForPlan,
   type ExistingVariantForPlan,
   MAX_VARIANTS_PER_PRODUCT,
   buildCombinations,
   countCombinations,
   exceedsVariantCap,
   isProductSellable,
   isVariantValueAvailable,
   planVariantSync,
   rebuildVariantRows,
   refreshVariantRowValues,
   resolveEffectiveSale,
   resolveVariantSale,
   selectVariantForSelection,
   variantTitleOf,
} from '@/lib/variants'

describe('lib/variants — combinations', () => {
   it('returns no combinations without options', () => {
      expect(buildCombinations([])).toEqual([])
      expect(countCombinations([])).toBe(1)
      expect(exceedsVariantCap([])).toBe(false)
   })

   it('builds the cartesian product with labels and signatures', () => {
      const combinations = buildCombinations([
         {
            title: 'رنگ',
            values: [{ value: 'مشکی' }, { value: 'سفید' }],
         },
         {
            title: 'حافظه',
            values: [{ value: '۲۵۶GB' }, { value: '۵۱۲GB' }],
         },
      ])

      expect(combinations).toHaveLength(4)
      expect(combinations[0]).toEqual({
         valueIndexes: [0, 0],
         label: 'مشکی / ۲۵۶GB',
         signature: '0,0',
      })
      expect(combinations[3]).toEqual({
         valueIndexes: [1, 1],
         label: 'سفید / ۵۱۲GB',
         signature: '1,1',
      })
      /* Every signature is unique — duplicates are detectable client-side. */
      expect(new Set(combinations.map((c) => c.signature)).size).toBe(4)
   })

   it('keeps a single option axis as single-value combinations', () => {
      const combinations = buildCombinations([
         { title: 'سایز', values: [{ value: 'L' }, { value: 'XL' }] },
      ])

      expect(combinations.map((c) => c.label)).toEqual(['L', 'XL'])
   })

   it('counts combinations without materialising them', () => {
      const big = Array.from({ length: 50 }, (_, i) => ({ value: `v${i}` }))
      const options = [
         { title: 'a', values: big },
         { title: 'b', values: big },
         { title: 'c', values: big },
      ]

      /* 50^3 = 125 000 > cap: the count clamps instead of allocating. */
      expect(countCombinations(options)).toBe(MAX_VARIANTS_PER_PRODUCT + 1)
      expect(exceedsVariantCap(options)).toBe(true)
      expect(countCombinations([{ values: big }])).toBe(50)
      expect(exceedsVariantCap([{ values: big }])).toBe(false)
   })
})

describe('lib/variants — effective sale', () => {
   const base = { price: 1000, discount: 100, stock: 7, isAvailable: true }

   it('falls back to product-level values without variants', () => {
      const sale = resolveEffectiveSale(base, [])

      expect(sale).toMatchObject({
         price: 1000,
         discount: 100,
         finalPrice: 900,
         stock: 7,
         isAvailable: true,
         hasVariants: false,
      })
      expect(resolveEffectiveSale(base, null).hasVariants).toBe(false)
   })

   it('ignores an unavailable variant when it would set the display price', () => {
      /* The cheap variant is switched off. A shopper cannot buy it at any
         price, so it must not set «از …» on the card — the cheapest
         BUYABLE variant does. */
      const sale = resolveEffectiveSale(base, [
         { price: 900, discount: 0, stock: 5, isAvailable: false },
         { price: 2000, discount: 500, stock: 2, isAvailable: true },
      ])

      expect(sale.price).toBe(2000)
      expect(sale.discount).toBe(500)
      expect(sale.isAvailable).toBe(true)
   })

   it('falls back to the product price when no variant is buyable', () => {
      /* Every variant is off. There is no «cheapest buyable» to show, so the
         product's own price is the only honest number — and the card is marked
         unavailable so the UI does not offer a buy action. */
      const sale = resolveEffectiveSale(base, [
         { price: 900, discount: 0, stock: 5, isAvailable: false },
         { price: 1500, discount: 0, stock: 0, isAvailable: false },
      ])

      expect(sale.price).toBe(base.price)
      expect(sale.discount).toBe(base.discount)
      expect(sale.isAvailable).toBe(false)
   })

   it('shows the cheapest variant and sums available stock', () => {
      const sale = resolveEffectiveSale(base, [
         { price: null, discount: null, stock: 3, isAvailable: true },
         { price: 2000, discount: 500, stock: 2, isAvailable: true },
         { price: 900, discount: 0, stock: 5, isAvailable: false },
      ])

      /* Cheapest final price: 2000-500=1500 vs 1000-100=900 vs 900-0=900
         (unavailable) → 900 from the first variant. */
      expect(sale.price).toBe(1000)
      expect(sale.discount).toBe(100)
      expect(sale.hasVariants).toBe(true)
      /* Only AVAILABLE variants count towards stock. */
      expect(sale.stock).toBe(5)
   })

   it('is unavailable when the product is off sale or no variant is', () => {
      expect(
         resolveEffectiveSale({ ...base, isAvailable: false }, [
            { price: null, discount: null, stock: 3, isAvailable: true },
         ]).isAvailable
      ).toBe(false)
      expect(
         resolveEffectiveSale(base, [
            { price: null, discount: null, stock: 3, isAvailable: false },
         ]).isAvailable
      ).toBe(false)
   })

   it('clamps a variant discount to its own effective price', () => {
      const sale = resolveVariantSale(base, {
         price: 300,
         discount: 900,
         stock: 1,
         isAvailable: true,
      })

      expect(sale.price).toBe(300)
      expect(sale.discount).toBe(300)
      expect(sale.finalPrice).toBe(0)
      expect(sale.hasVariants).toBe(true)
      expect(sale.stock).toBe(1)
   })

   it('ignores negative or fractional stock', () => {
      const sale = resolveVariantSale(base, {
         price: null,
         discount: null,
         stock: -4,
         isAvailable: true,
      })

      expect(sale.stock).toBe(0)
   })
})

const existing = (
   over: Partial<ExistingVariantForPlan> & { id: string }
): ExistingVariantForPlan => ({
   valueKeys: [],
   sku: null,
   price: null,
   discount: null,
   stock: 0,
   image: null,
   isAvailable: true,
   orderRefCount: 0,
   ...over,
})
const desired = (
   over: Partial<DesiredVariantForPlan> & { valueKeys: string[] }
): DesiredVariantForPlan => ({
   id: null,
   sku: null,
   price: null,
   discount: null,
   stock: 0,
   image: null,
   isAvailable: true,
   ...over,
})

describe('lib/variants — plan sync', () => {
   it('creates new variants and deletes unreferenced leftovers', () => {
      const plan = planVariantSync(
         [desired({ valueKeys: ['b'] })],
         [existing({ id: 'v-old', valueKeys: ['a'] })],
         1
      )

      expect(plan.errors).toEqual([])
      expect(plan.creates).toHaveLength(1)
      expect(plan.deletes).toEqual(['v-old'])
      expect(plan.husks).toEqual([])
   })

   it('updates an existing variant in place when the combination is kept', () => {
      const plan = planVariantSync(
         [
            desired({
               id: 'v1',
               valueKeys: ['a', 'b'],
               stock: 9,
            }),
         ],
         [existing({ id: 'v1', valueKeys: ['b', 'a'], stock: 2 })],
         2
      )

      expect(plan.errors).toEqual([])
      expect(plan.creates).toEqual([])
      expect(plan.deletes).toEqual([])
      expect(plan.updates).toHaveLength(1)
      expect(plan.updates[0].id).toBe('v1')
      expect(plan.updates[0].variant.stock).toBe(9)
   })

   it('rejects duplicate combinations and wrong shapes', () => {
      const duplicate = planVariantSync(
         [
            desired({ valueKeys: ['a', 'b'] }),
            desired({ valueKeys: ['b', 'a'] }),
         ],
         [],
         2
      )
      expect(duplicate.errors).toContain('DUPLICATE_COMBINATION')

      const shape = planVariantSync([desired({ valueKeys: ['a'] })], [], 2)
      expect(shape.errors).toContain('SHAPE')

      const overCap = planVariantSync(
         Array.from({ length: MAX_VARIANTS_PER_PRODUCT + 1 }, (_, i) =>
            desired({ valueKeys: [`k${i}`] })
         ),
         [],
         1
      )
      expect(overCap.errors).toEqual(['LIMIT_EXCEEDED'])
   })

   it('never deletes or re-combines a variant referenced by orders', () => {
      const plan = planVariantSync(
         [desired({ id: 'v1', valueKeys: ['x'] })],
         [existing({ id: 'v1', valueKeys: ['y'], orderRefCount: 2 })],
         1
      )

      /* Combination change on a historical variant is refused… */
      expect(plan.errors).toContain('COMBINATION_LOCKED')
      expect(plan.updates).toEqual([])

      /* …and an unreferenced-by-this-plan historical variant becomes a husk
         instead of a delete. */
      const husk = planVariantSync(
         [],
         [existing({ id: 'v9', orderRefCount: 1 })],
         1
      )
      expect(husk.deletes).toEqual([])
      expect(husk.husks).toEqual(['v9'])
   })

   it('allows a combination change when no order references the variant', () => {
      const plan = planVariantSync(
         [desired({ id: 'v1', valueKeys: ['new'] })],
         [existing({ id: 'v1', valueKeys: ['old'], orderRefCount: 0 })],
         1
      )

      expect(plan.errors).toEqual([])
      expect(plan.updates[0].variant.valueKeys).toEqual(['new'])
   })
})

describe('lib/variants — sale gate', () => {
   /*
    * `status` (editorial lifecycle) and `isAvailable` (the owner's on/off
    * switch) are independent columns, so all four combinations are reachable
    * in the database and each one has a defined answer here.
    */
   it('sells only PUBLISHED products that are flagged available', () => {
      expect(
         isProductSellable({ status: 'PUBLISHED', isAvailable: true })
      ).toBe(true)
      expect(
         isProductSellable({ status: 'PUBLISHED', isAvailable: false })
      ).toBe(false)
      expect(isProductSellable({ status: 'DRAFT', isAvailable: true })).toBe(
         false
      )
      expect(isProductSellable({ status: 'ARCHIVED', isAvailable: true })).toBe(
         false
      )
   })

   it('is case-sensitive, so a stray lowercase status is never sellable', () => {
      expect(
         isProductSellable({ status: 'published', isAvailable: true })
      ).toBe(false)
   })

   it('exposes the status it compares against, so callers do not re-spell it', async () => {
      const { SELLABLE_PRODUCT_STATUS } = await import('@/lib/variants')

      expect(SELLABLE_PRODUCT_STATUS).toBe('PUBLISHED')
   })
})

describe('lib/variants — titles', () => {
   it('joins option values into a display title', () => {
      expect(variantTitleOf([{ value: 'مشکی' }, { value: '۲۵۶GB' }])).toBe(
         'مشکی / ۲۵۶GB'
      )
      expect(variantTitleOf(null)).toBeNull()
      expect(variantTitleOf([])).toBeNull()
      expect(variantTitleOf([{ value: '' }])).toBeNull()
   })
})
const selectableVariant = (
   id: string,
   values: Record<string, string>,
   overrides: { isAvailable?: boolean; stock?: number } = {}
) => ({
   id,
   values,
   isAvailable: overrides.isAvailable ?? true,
   stock: overrides.stock ?? 5,
})

describe('lib/variants — storefront selection', () => {
   it('resolves nothing without a selection', () => {
      expect(
         selectVariantForSelection(
            [selectableVariant('v1', { color: 'red' })],
            {}
         )
      ).toBeUndefined()
   })

   it('matches only a full combination on every axis', () => {
      const variants = [
         selectableVariant('v1', { color: 'red', size: '40' }),
         selectableVariant('v2', { color: 'red', size: '42' }),
      ]

      /* Partial selection: no variant offers "just" one of the two axes. */
      expect(
         selectVariantForSelection(variants, { color: 'red' })
      ).toBeUndefined()
      expect(
         selectVariantForSelection(variants, { color: 'red', size: '40' })?.id
      ).toBe('v1')
      expect(
         selectVariantForSelection(variants, { color: 'red', size: '42' })?.id
      ).toBe('v2')
      expect(
         selectVariantForSelection(variants, { color: 'blue', size: '40' })
      ).toBeUndefined()
   })

   it('ignores a variant offering fewer axes than the selection', () => {
      const variants = [selectableVariant('v1', { color: 'red' })]

      expect(
         selectVariantForSelection(variants, { color: 'red', size: '40' })
      ).toBeUndefined()
      expect(selectVariantForSelection(variants, { color: 'red' })?.id).toBe(
         'v1'
      )
   })

   it('gates a value on a sellable variant agreeing with the other axes', () => {
      const variants = [
         selectableVariant('v1', { color: 'red', size: '40' }),
         selectableVariant('v2', { color: 'blue', size: '42' }, { stock: 0 }),
         selectableVariant(
            'v3',
            { color: 'green', size: '40' },
            { isAvailable: false }
         ),
         selectableVariant('v4', { color: 'blue', size: '40' }),
      ]

      /* Empty selection: only values with a sellable variant are pickable. */
      expect(isVariantValueAvailable(variants, {}, 'color', 'red')).toBe(true)
      expect(isVariantValueAvailable(variants, {}, 'color', 'blue')).toBe(true)
      expect(isVariantValueAvailable(variants, {}, 'color', 'green')).toBe(
         false
      )
      expect(isVariantValueAvailable(variants, {}, 'color', 'white')).toBe(
         false
      )

      /* After picking red, size 42 loses its only (in-stock) variant. */
      expect(
         isVariantValueAvailable(variants, { color: 'red' }, 'size', '40')
      ).toBe(true)
      expect(
         isVariantValueAvailable(variants, { color: 'red' }, 'size', '42')
      ).toBe(false)

      /* The axis under test is exempt from the agreement check. */
      expect(
         isVariantValueAvailable(variants, { size: '42' }, 'color', 'blue')
      ).toBe(false)
      expect(
         isVariantValueAvailable(variants, { size: '40' }, 'color', 'red')
      ).toBe(true)
   })
})

describe('lib/variants — wizard matrix rows', () => {
   const colorAxis = {
      title: 'رنگ',
      values: [{ value: 'مشکی' }, { value: 'سفید' }],
   }
   const sizeAxis = {
      title: 'سایز',
      values: [{ value: '40' }, { value: '42' }],
   }

   it('builds default rows for a fresh matrix', () => {
      const rows = rebuildVariantRows([colorAxis, sizeAxis], [])

      expect(rows).toHaveLength(4)
      expect(rows[0]).toEqual({
         values: ['مشکی', '40'],
         stock: 0,
         isAvailable: true,
      })
      expect(rows[3].values).toEqual(['سفید', '42'])
   })

   it('honours the default stock argument', () => {
      const rows = rebuildVariantRows([colorAxis], [], 7)

      expect(rows[0].stock).toBe(7)
   })

   it('keeps overrides for rows whose values still exist', () => {
      const previous = [
         { id: 'v1', values: ['مشکی', '40'], stock: 5, price: 900 },
         { id: 'v2', values: ['مشکی', '42'], stock: 2 },
         { id: 'v3', values: ['سفید', '40'], stock: 1 },
         { id: 'v4', values: ['سفید', '42'], stock: 8 },
      ]

      const rows = rebuildVariantRows([colorAxis, sizeAxis], previous)

      /* Every combination survived — ids and overrides travel with them. */
      expect(rows).toEqual(previous)
   })

   it('drops rows of removed combinations and defaults the new ones', () => {
      const previous = [
         { id: 'v1', values: ['مشکی', '40'], stock: 5 },
         { id: 'v2', values: ['سفید', '42'], stock: 8 },
      ]
      const shrunk = { title: 'سایز', values: [{ value: '40' }] }

      const rows = rebuildVariantRows([colorAxis, shrunk], previous)

      expect(rows).toEqual([
         { id: 'v1', values: ['مشکی', '40'], stock: 5 },
         { values: ['سفید', '40'], stock: 0, isAvailable: true },
      ])
   })

   it('returns no rows without axes', () => {
      expect(rebuildVariantRows([], [{ values: ['مشکی'] }])).toEqual([])
   })

   it('refreshes values in place for structure-preserving edits', () => {
      const previous = [
         { id: 'v1', values: ['مشکی', '40'], stock: 5, sku: 'S1' },
         { id: 'v2', values: ['سفید', '40'], stock: 2 },
      ]
      const renamed = {
         title: 'رنگ',
         values: [{ value: ' Noir ' }, { value: 'سفید' }],
      }

      const rows = refreshVariantRowValues(
         [renamed, { title: 'سایز', values: [{ value: '40' }] }],
         previous
      )

      /* Overrides kept, value strings refreshed positionally. */
      expect(rows).toEqual([
         { id: 'v1', values: [' Noir ', '40'], stock: 5, sku: 'S1' },
         { id: 'v2', values: ['سفید', '40'], stock: 2 },
      ])
   })

   it('falls back to the signature rebuild when rows are misaligned', () => {
      const previous = [
         { id: 'v1', values: ['مشکی'], stock: 5 },
         { id: 'v2', values: ['سفید'], stock: 2 },
      ]

      /* Two axes now, but the rows only know one value — positional refresh
         is unsound, so the signature path decides: no old value string
         matches a two-value combination, every row restarts from defaults. */
      const rows = refreshVariantRowValues([colorAxis, sizeAxis], previous)

      expect(rows).toHaveLength(4)
      expect(rows[0]).toEqual({
         values: ['مشکی', '40'],
         stock: 0,
         isAvailable: true,
      })
      expect(rows[3]).toEqual({
         values: ['سفید', '42'],
         stock: 0,
         isAvailable: true,
      })
   })

   it('falls back to the signature rebuild for empty previous rows', () => {
      const rows = refreshVariantRowValues([colorAxis], [])

      expect(rows).toEqual([
         { values: ['مشکی'], stock: 0, isAvailable: true },
         { values: ['سفید'], stock: 0, isAvailable: true },
      ])
   })
})

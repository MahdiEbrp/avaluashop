import {
   CatalogSyncError,
   CONFLICT_SYNC_CODES,
   filledAttributeDefinitionIds,
   findMissingRequiredAttributes,
   findPublishGateViolations,
   syncProductAttributeValues,
   syncProductVariants,
} from '@/lib/product-catalog-sync'

import { prismaMock } from '../support/db'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

/* The value validator is pure, but its defensive "unknown error" path can
   only be reached by making it throw something other than
   AttributeValueError — so it is wrapped in a delegating spy. */
const { normalizeSpy } = vi.hoisted(() => ({ normalizeSpy: vi.fn() }))
vi.mock('@/lib/attributes', async (importOriginal) => {
   const actual = await importOriginal<typeof import('@/lib/attributes')>()
   normalizeSpy.mockImplementation(
      (...args: Parameters<typeof actual.normalizeAttributeValue>) =>
         actual.normalizeAttributeValue(...args)
   )
   return {
      ...actual,
      normalizeAttributeValue: (
         ...args: Parameters<typeof actual.normalizeAttributeValue>
      ) => normalizeSpy(...args),
   }
})

/* The sync functions take the transaction client directly; the shared mock
   stands in for it (its `$transaction` hands the same object back). */
const tx = prismaMock as never

function expectSyncCode(promise: Promise<unknown>, code: string) {
   return expect(promise).rejects.toMatchObject({
      name: 'CatalogSyncError',
      code,
   })
}

beforeEach(() => {
   prismaMock.productAttributeValue.deleteMany.mockReset()
   prismaMock.productAttributeValue.createMany.mockReset()
   prismaMock.productAttributeValue.groupBy.mockReset()
   prismaMock.attributeDefinition.findMany.mockReset()
   prismaMock.categoryAttribute.findMany.mockReset()
   prismaMock.productOption.findMany.mockReset()
   prismaMock.productOption.create.mockReset()
   prismaMock.productOption.update.mockReset()
   prismaMock.productOption.findUnique.mockReset()
   prismaMock.productOption.deleteMany.mockReset()
   prismaMock.productOptionValue.create.mockReset()
   prismaMock.productOptionValue.createMany.mockReset()
   prismaMock.productOptionValue.update.mockReset()
   prismaMock.productOptionValue.deleteMany.mockReset()
   prismaMock.productVariant.findMany.mockReset()
   prismaMock.productVariant.create.mockReset()
   prismaMock.productVariant.update.mockReset()
   prismaMock.productVariant.updateMany.mockReset()
   prismaMock.productVariant.deleteMany.mockReset()
   prismaMock.orderItem.groupBy.mockReset()
   prismaMock.cartItem.deleteMany.mockReset()

   /* Sensible defaults: no existing catalog state. */
   prismaMock.attributeDefinition.findMany.mockResolvedValue([])
   prismaMock.categoryAttribute.findMany.mockResolvedValue([])
   prismaMock.productAttributeValue.groupBy.mockResolvedValue([])
   prismaMock.productOption.findMany.mockResolvedValue([])
   prismaMock.productOption.findUnique.mockResolvedValue(null)
   prismaMock.productOption.create.mockResolvedValue({ id: 'opt-new' })
   prismaMock.productOptionValue.create.mockResolvedValue({ id: 'val-new' })
   prismaMock.productVariant.findMany.mockResolvedValue([])
   prismaMock.orderItem.groupBy.mockResolvedValue([])
})

describe('syncProductAttributeValues', () => {
   it('clears all values when the draft set is empty', async () => {
      await syncProductAttributeValues(tx, 'p1', [])

      expect(prismaMock.productAttributeValue.deleteMany).toHaveBeenCalledWith({
         where: { productId: 'p1' },
      })
      expect(prismaMock.productAttributeValue.createMany).not.toHaveBeenCalled()
   })

   it('replaces the value set with normalized rows', async () => {
      prismaMock.attributeDefinition.findMany.mockResolvedValue([
         { id: 'def1', type: 'TEXT', options: [] },
      ])

      await syncProductAttributeValues(tx, 'p1', [
         { definitionId: 'def1', text: ' آلومینیوم ' },
      ])

      expect(prismaMock.productAttributeValue.deleteMany).toHaveBeenCalledWith({
         where: { productId: 'p1' },
      })
      expect(prismaMock.productAttributeValue.createMany).toHaveBeenCalledWith({
         data: [
            expect.objectContaining({
               productId: 'p1',
               definitionId: 'def1',
               valueText: 'آلومینیوم',
            }),
         ],
      })
   })

   it('rejects two drafts for the same attribute before writing anything', async () => {
      prismaMock.attributeDefinition.findMany.mockResolvedValue([
         { id: 'def1', type: 'TEXT', options: [] },
      ])

      /* Both drafts normalize to a row with the same key, which the unique
         index would reject mid-transaction as a 500. Caught before the delete
         too, so a failed save cannot leave the product without its old values. */
      await expectSyncCode(
         syncProductAttributeValues(tx, 'p1', [
            { definitionId: 'def1', text: 'آلومینیوم' },
            { definitionId: 'def1', text: 'پلاستیک' },
         ]),
         'DUPLICATE_ATTRIBUTE_VALUE'
      )
      expect(prismaMock.productAttributeValue.deleteMany).not.toHaveBeenCalled()
      expect(prismaMock.productAttributeValue.createMany).not.toHaveBeenCalled()
   })

   it('accepts one draft per attribute, which is the normal shape', async () => {
      prismaMock.attributeDefinition.findMany.mockResolvedValue([
         { id: 'def1', type: 'TEXT', options: [] },
         { id: 'def2', type: 'NUMBER', options: [] },
      ])

      await syncProductAttributeValues(tx, 'p1', [
         { definitionId: 'def1', text: 'آلومینیوم' },
         { definitionId: 'def2', number: 12 },
      ])

      expect(
         prismaMock.productAttributeValue.createMany.mock.calls[0][0].data
      ).toHaveLength(2)
   })

   it('does not mistake a repeated option value inside one MULTI_SELECT draft for two drafts', async () => {
      prismaMock.attributeDefinition.findMany.mockResolvedValue([
         {
            id: 'def1',
            type: 'MULTI_SELECT',
            options: [{ id: 'a' }, { id: 'b' }],
         },
      ])

      /* One draft, two distinct options — the duplicate-draft check counts
         drafts by definition, not rows, so this must pass it and be rejected
         later by the normalizer's own rule only if the option repeats. */
      await syncProductAttributeValues(tx, 'p1', [
         { definitionId: 'def1', optionIds: ['a', 'b'] },
      ])

      expect(
         prismaMock.productAttributeValue.createMany.mock.calls[0][0].data
      ).toHaveLength(2)
   })

   it('throws UNKNOWN_DEFINITION for a draft without a definition', async () => {
      prismaMock.attributeDefinition.findMany.mockResolvedValue([])

      await expectSyncCode(
         syncProductAttributeValues(tx, 'p1', [
            { definitionId: 'ghost', text: 'x' },
         ]),
         'UNKNOWN_DEFINITION'
      )
      expect(prismaMock.productAttributeValue.deleteMany).not.toHaveBeenCalled()
   })

   it('propagates option validation errors from the attribute lib', async () => {
      prismaMock.attributeDefinition.findMany.mockResolvedValue([
         { id: 'def1', type: 'SINGLE_SELECT', options: [{ id: 'mine' }] },
      ])

      await expectSyncCode(
         syncProductAttributeValues(tx, 'p1', [
            { definitionId: 'def1', optionIds: ['foreign'] },
         ]),
         'OPTION_NOT_IN_DEFINITION'
      )
   })

   it('re-throws non-attribute errors untouched so bugs stay visible', async () => {
      prismaMock.attributeDefinition.findMany.mockResolvedValue([
         { id: 'def1', type: 'TEXT', options: [] },
      ])
      normalizeSpy.mockImplementationOnce(() => {
         throw new Error('boom')
      })

      await expect(
         syncProductAttributeValues(tx, 'p1', [
            { definitionId: 'def1', text: 'x' },
         ])
      ).rejects.toThrow('boom')
      expect(prismaMock.productAttributeValue.deleteMany).not.toHaveBeenCalled()
   })

   it('skips createMany when every draft normalizes to no rows', async () => {
      prismaMock.attributeDefinition.findMany.mockResolvedValue([
         { id: 'def1', type: 'TEXT', options: [] },
      ])

      await syncProductAttributeValues(tx, 'p1', [
         { definitionId: 'def1', text: ' '.repeat(3) },
      ])

      expect(prismaMock.productAttributeValue.deleteMany).toHaveBeenCalled()
      expect(
         prismaMock.productAttributeValue.createMany
      ).not.toHaveBeenCalled()
   })
})

describe('filledAttributeDefinitionIds', () => {
   it('collects the definition ids that already have a value', async () => {
      prismaMock.productAttributeValue.groupBy.mockResolvedValue([
         { definitionId: 'def1' },
         { definitionId: 'def2' },
      ])

      await expect(filledAttributeDefinitionIds(tx, 'p1')).resolves.toEqual(
         new Set(['def1', 'def2'])
      )
   })
})

describe('findMissingRequiredAttributes (sync gate)', () => {
   it('returns [] without categories', async () => {
      await expect(
         findMissingRequiredAttributes(tx, 'p1', [])
      ).resolves.toEqual([])
      expect(prismaMock.categoryAttribute.findMany).not.toHaveBeenCalled()
   })

   it('reports required attributes without values, by name', async () => {
      prismaMock.category.findMany.mockResolvedValue([
         { id: 'c1', parentId: null },
      ])
      prismaMock.attributeDefinition.findMany.mockResolvedValue([])
      prismaMock.categoryAttribute.findMany.mockResolvedValue([
         {
            categoryId: 'c1',
            attributeId: 'a1',
            isRequired: false,
            sortOrder: 0,
            attribute: {
               id: 'a1',
               name: 'رنگ',
               key: 'a1',
               type: 'TEXT',
               unit: null,
               /* Required at the definition level, optional at the link —
                  the `link || definition` rule has to honour it. */
               isRequired: true,
               isActive: true,
               isGlobal: false,
               isFilterable: false,
               showOnProductPage: true,
               groupId: null,
            },
         },
         {
            categoryId: 'c1',
            attributeId: 'a2',
            isRequired: true,
            sortOrder: 0,
            attribute: {
               id: 'a2',
               name: 'سایز',
               key: 'a2',
               type: 'TEXT',
               unit: null,
               isRequired: false,
               isActive: true,
               isGlobal: false,
               isFilterable: false,
               showOnProductPage: true,
               groupId: null,
            },
         },
      ])
      prismaMock.productAttributeValue.groupBy.mockResolvedValue([
         { definitionId: 'a2' },
      ])

      await expect(
         findMissingRequiredAttributes(tx, 'p1', ['c1'])
      ).resolves.toEqual(['رنگ'])
   })
})

describe('syncProductVariants — input validation', () => {
   it('caps the number of option axes', () => {
      const options = Array.from({ length: 4 }, (_, i) => ({
         title: `opt${i}`,
         values: [{ value: 'v' }],
      }))
      return expectSyncCode(
         syncProductVariants(tx, 'p1', { options, variants: [] }),
         'OPTION_LIMIT_EXCEEDED'
      )
   })

   it('caps the number of values per axis', () => {
      const values = Array.from({ length: 51 }, (_, i) => ({
         value: `v${i}`,
      }))
      return expectSyncCode(
         syncProductVariants(tx, 'p1', {
            options: [{ title: 'رنگ', values }],
            variants: [],
         }),
         'OPTION_VALUE_LIMIT_EXCEEDED'
      )
   })

   it('rejects duplicate option titles and values', async () => {
      await expectSyncCode(
         syncProductVariants(tx, 'p1', {
            options: [
               { title: 'رنگ', values: [{ value: 'a' }] },
               { title: ' رنگ ', values: [{ value: 'b' }] },
            ],
            variants: [],
         }),
         'DUPLICATE_OPTION_TITLE'
      )
      await expectSyncCode(
         syncProductVariants(tx, 'p1', {
            options: [
               { title: 'رنگ', values: [{ value: 'a' }, { value: ' a ' }] },
            ],
            variants: [],
         }),
         'DUPLICATE_OPTION_VALUE'
      )
   })

   it('caps variants and rejects duplicate SKUs', async () => {
      await expectSyncCode(
         syncProductVariants(tx, 'p1', {
            options: [{ title: 'رنگ', values: [{ value: 'a' }] }],
            variants: Array.from({ length: 201 }, (_, i) => ({
               values: ['a'],
               sku: `sku-${i}`,
            })),
         }),
         'VARIANT_LIMIT_EXCEEDED'
      )
      await expectSyncCode(
         syncProductVariants(tx, 'p1', {
            options: [{ title: 'رنگ', values: [{ value: 'a' }] }],
            variants: [
               { values: ['a'], sku: 'same' },
               { values: ['a'], sku: 'same' },
            ],
         }),
         'DUPLICATE_SKU'
      )
   })

   it('exposes which sync codes are conflicts (409) vs bad input (400)', () => {
      expect(CONFLICT_SYNC_CODES).toContain('VARIANT_COMBINATION_LOCKED')
      expect(CONFLICT_SYNC_CODES).toContain('DUPLICATE_SKU')
      expect(CONFLICT_SYNC_CODES).not.toContain('VARIANT_SHAPE')
   })

   it('errors carry the CatalogSyncError name', () => {
      const error = new CatalogSyncError('VARIANT_SHAPE')
      expect(error).toBeInstanceOf(Error)
      expect(error.name).toBe('CatalogSyncError')
      expect(error.code).toBe('VARIANT_SHAPE')
   })
})

describe('syncProductVariants — DB flow', () => {
   const colorOption = {
      id: 'opt1',
      title: 'رنگ',
      sortOrder: 0,
      values: [
         { id: 'val-black', value: 'مشکی', colorCode: '#000000', sortOrder: 0 },
         { id: 'val-white', value: 'سفید', colorCode: null, sortOrder: 1 },
      ],
   }

   it('creates new options and variants from scratch', async () => {
      /* After syncOptions runs, resolveDesiredVariants re-reads the axes. */
      prismaMock.productOption.findMany.mockResolvedValue([colorOption])
      prismaMock.productOption.create.mockResolvedValue({ id: 'opt1' })

      await syncProductVariants(tx, 'p1', {
         options: [
            {
               title: 'رنگ',
               values: [{ value: 'مشکی' }, { value: 'سفید' }],
            },
         ],
         variants: [{ values: ['مشکی'], stock: 3, sku: 'SKU-1' }],
      })

      expect(prismaMock.productOptionValue.createMany).toHaveBeenCalledWith({
         data: [
            expect.objectContaining({ optionId: 'opt1', value: 'مشکی' }),
            expect.objectContaining({ optionId: 'opt1', value: 'سفید' }),
         ],
      })
      expect(prismaMock.productVariant.create).toHaveBeenCalledWith({
         data: expect.objectContaining({
            productId: 'p1',
            sku: 'SKU-1',
            stock: 3,
            isAvailable: true,
            optionValues: { create: [{ optionValueId: 'val-black' }] },
         }),
      })
   })

   it('deletes stale options that the wizard dropped', async () => {
      prismaMock.productOption.findMany
         .mockResolvedValueOnce([
            {
               id: 'opt-gone',
               title: 'سایز',
               sortOrder: 0,
               values: [{ id: 'val-l', value: 'L' }],
            },
         ])
         .mockResolvedValueOnce([])

      await syncProductVariants(tx, 'p1', { options: [], variants: [] })

      expect(prismaMock.productOption.deleteMany).toHaveBeenCalledWith({
         where: { id: { in: ['opt-gone'] } },
      })
   })

   it('updates existing option values in place and removes dropped ones', async () => {
      prismaMock.productOption.findMany
         .mockResolvedValueOnce([colorOption])
         .mockResolvedValueOnce([colorOption])
      prismaMock.productOption.findUnique.mockResolvedValue({
         title: 'رنگ',
         sortOrder: 0,
      })
      /* v1 already exists with the SAME combination → plain in-place update. */
      prismaMock.productVariant.findMany.mockResolvedValue([
         {
            id: 'v1',
            sku: null,
            price: null,
            discount: null,
            stock: 5,
            image: null,
            isAvailable: true,
            optionValues: [{ optionValueId: 'val-black' }],
         },
      ])

      await syncProductVariants(tx, 'p1', {
         options: [
            {
               id: 'opt1',
               title: 'رنگ',
               values: [{ id: 'val-black', value: 'مشکی' }],
            },
         ],
         variants: [{ id: 'v1', values: ['مشکی'], stock: 1 }],
      })

      expect(prismaMock.productOptionValue.update).toHaveBeenCalledWith({
         where: { id: 'val-black' },
         data: expect.objectContaining({ value: 'مشکی' }),
      })
      expect(prismaMock.productOptionValue.deleteMany).toHaveBeenCalledWith({
         where: { id: { in: ['val-white'] } },
      })
      /* Combination unchanged → no optionValues rewrite on the variant. */
      expect(prismaMock.productVariant.update).toHaveBeenCalledWith({
         where: { id: 'v1' },
         data: expect.not.objectContaining({ optionValues: expect.anything() }),
      })
   })

   it('refuses unknown variant values', async () => {
      prismaMock.productOption.findMany.mockResolvedValue([colorOption])

      await expectSyncCode(
         syncProductVariants(tx, 'p1', {
            options: [
               {
                  id: 'opt1',
                  title: 'رنگ',
                  values: [{ id: 'val-black', value: 'مشکی' }],
               },
            ],
            variants: [{ values: ['قرمز'] }],
         }),
         'VARIANT_VALUE_NOT_FOUND'
      )
   })

   it('turns dropped variants into husks when orders reference them', async () => {
      prismaMock.productOption.findMany.mockResolvedValue([colorOption])
      prismaMock.productVariant.findMany.mockResolvedValue([
         {
            id: 'v-old',
            sku: null,
            price: null,
            discount: null,
            stock: 2,
            image: null,
            isAvailable: true,
            optionValues: [{ optionValueId: 'val-white' }],
         },
      ])
      prismaMock.orderItem.groupBy.mockResolvedValue([
         { variantId: 'v-old', _count: { _all: 3 } },
      ])

      await syncProductVariants(tx, 'p1', {
         options: [
            {
               id: 'opt1',
               title: 'رنگ',
               values: [{ id: 'val-black', value: 'مشکی' }],
            },
         ],
         variants: [{ id: 'v1', values: ['مشکی'] }],
      })

      expect(prismaMock.productVariant.updateMany).toHaveBeenCalledWith({
         where: { id: { in: ['v-old'] } },
         data: { stock: 0, isAvailable: false },
      })
      expect(
         prismaMock.productVariant.deleteMany
      ).not.toHaveBeenCalled()
   })

   it('deletes dropped variants and their cart lines when no orders exist', async () => {
      prismaMock.productOption.findMany.mockResolvedValue([colorOption])
      prismaMock.productVariant.findMany.mockResolvedValue([
         {
            id: 'v-old',
            sku: null,
            price: null,
            discount: null,
            stock: 2,
            image: null,
            isAvailable: true,
            optionValues: [{ optionValueId: 'val-white' }],
         },
      ])

      await syncProductVariants(tx, 'p1', {
         options: [
            {
               id: 'opt1',
               title: 'رنگ',
               values: [{ id: 'val-black', value: 'مشکی' }],
            },
         ],
         variants: [{ id: 'v1', values: ['مشکی'] }],
      })

      expect(prismaMock.cartItem.deleteMany).toHaveBeenCalledWith({
         where: { variantId: { in: ['v-old'] } },
      })
      expect(prismaMock.productVariant.deleteMany).toHaveBeenCalledWith({
         where: { id: { in: ['v-old'] } },
      })
   })

   it('locks the combination of a variant that orders reference', async () => {
      prismaMock.productOption.findMany.mockResolvedValue([colorOption])
      prismaMock.productVariant.findMany.mockResolvedValue([
         {
            id: 'v1',
            sku: null,
            price: null,
            discount: null,
            stock: 2,
            image: null,
            isAvailable: true,
            optionValues: [{ optionValueId: 'val-white' }],
         },
      ])
      prismaMock.orderItem.groupBy.mockResolvedValue([
         { variantId: 'v1', _count: { _all: 1 } },
      ])

      /* v1 keeps its id but moves to a different combination → locked. */
      await expectSyncCode(
         syncProductVariants(tx, 'p1', {
            options: [
               {
                  id: 'opt1',
                  title: 'رنگ',
                  values: [
                     { id: 'val-black', value: 'مشکی' },
                     { id: 'val-white', value: 'سفید' },
                  ],
               },
            ],
            variants: [{ id: 'v1', values: ['مشکی'] }],
         }),
         'VARIANT_COMBINATION_LOCKED'
      )
   })

   it('skips blank option values instead of storing or failing on them', async () => {
      /* Validation treats blanks as "not filled in": they neither trigger
         the duplicate check nor reach the database. */
      prismaMock.productOption.findMany
         .mockResolvedValueOnce([])
         .mockResolvedValueOnce([])

      await expectSyncCode(
         syncProductVariants(tx, 'p1', {
            options: [
               { title: 'رنگ', values: [{ value: '' }, { value: 'مشکی' }] },
            ],
            variants: [],
         }),
         'VARIANT_SHAPE'
      )

      expect(prismaMock.productOptionValue.createMany).toHaveBeenCalledWith({
         data: [expect.objectContaining({ value: 'مشکی' })],
      })
   })

   it('rejects when the reloaded axes no longer match the submitted count', async () => {
      /* syncOptions created one axis, but the reload sees none (a concurrent
         delete) — the shape guard must fire instead of mis-aligning values. */
      prismaMock.productOption.findMany.mockResolvedValue([])

      await expectSyncCode(
         syncProductVariants(tx, 'p1', {
            options: [{ title: 'رنگ', values: [{ value: 'مشکی' }] }],
            variants: [],
         }),
         'VARIANT_SHAPE'
      )
   })

   it('creates an axis without values without writing value rows', async () => {
      prismaMock.productOption.findMany
         .mockResolvedValueOnce([])
         .mockResolvedValueOnce([])

      await expectSyncCode(
         syncProductVariants(tx, 'p1', {
            options: [{ title: 'سایز', values: [] }],
            variants: [],
         }),
         'VARIANT_SHAPE'
      )

      expect(prismaMock.productOption.create).toHaveBeenCalled()
      expect(
         prismaMock.productOptionValue.createMany
      ).not.toHaveBeenCalled()
   })

   it('rewrites option links when an unreferenced variant changes combination', async () => {
      prismaMock.productOption.findMany
         .mockResolvedValueOnce([colorOption])
         .mockResolvedValueOnce([colorOption])
      prismaMock.productOption.findUnique.mockResolvedValue({
         title: 'رنگ',
         sortOrder: 0,
      })
      prismaMock.productVariant.findMany.mockResolvedValue([
         {
            id: 'v1',
            sku: null,
            price: null,
            discount: null,
            stock: 2,
            image: null,
            isAvailable: true,
            /* Two stale links: the diff must reorder/rewrite them. */
            optionValues: [
               { optionValueId: 'val-white' },
               { optionValueId: 'val-black' },
            ],
         },
      ])

      await syncProductVariants(tx, 'p1', {
         options: [
            {
               id: 'opt1',
               title: 'رنگ',
               values: [
                  { id: 'val-black', value: 'مشکی' },
                  { id: 'val-white', value: 'سفید' },
               ],
            },
         ],
         variants: [{ id: 'v1', values: ['مشکی'], stock: 4 }],
      })

      expect(prismaMock.productVariant.update).toHaveBeenCalledWith({
         where: { id: 'v1' },
         data: expect.objectContaining({
            stock: 4,
            optionValues: {
               deleteMany: {},
               create: [{ optionValueId: 'val-black' }],
            },
         }),
      })
   })

   it('matches existing values by string when no id is submitted', async () => {
      prismaMock.productOption.findMany
         .mockResolvedValueOnce([colorOption])
         .mockResolvedValueOnce([colorOption])
      prismaMock.productOption.findUnique.mockResolvedValue({
         /* The wizard renamed the axis: title/sortOrder must be updated. */
         title: 'رنگ',
         sortOrder: 0,
      })

      await syncProductVariants(tx, 'p1', {
         options: [
            {
               id: 'opt1',
               title: 'رنگ و مدل',
               values: [
                  { value: 'مشکی' },
                  { value: '', colorCode: '#123456' },
                  { value: 'رز', colorCode: '#aa0033' },
                  { value: 'نیلی' },
               ],
            },
         ],
         variants: [],
      })

      /* 'مشکی' has no id but matches by value → in-place update. */
      expect(prismaMock.productOptionValue.update).toHaveBeenCalledWith({
         where: { id: 'val-black' },
         data: expect.objectContaining({ value: 'مشکی' }),
      })
      /* Blank values are skipped; 'رز' is new → create with its color code;
         'نیلی' is new without one → null. */
      expect(prismaMock.productOptionValue.create).toHaveBeenCalledWith({
         data: expect.objectContaining({
            optionId: 'opt1',
            value: 'رز',
            colorCode: '#aa0033',
         }),
      })
      expect(prismaMock.productOptionValue.create).toHaveBeenCalledWith({
         data: expect.objectContaining({
            optionId: 'opt1',
            value: 'نیلی',
            colorCode: null,
         }),
      })
      /* The dropped 'سفید' value is removed. */
      expect(prismaMock.productOptionValue.deleteMany).toHaveBeenCalledWith({
         where: { id: { in: ['val-white'] } },
      })
      /* Renamed axis → title/sortOrder update. */
      expect(prismaMock.productOption.update).toHaveBeenCalledWith({
         where: { id: 'opt1' },
         data: { title: 'رنگ و مدل', sortOrder: 0 },
      })
   })

   it('ignores order references with a null variant id when diffing', async () => {
      prismaMock.productOption.findMany.mockResolvedValue([colorOption])
      prismaMock.productVariant.findMany.mockResolvedValue([
         {
            id: 'v1',
            sku: null,
            price: null,
            discount: null,
            stock: 2,
            image: null,
            isAvailable: true,
            optionValues: [{ optionValueId: 'val-white' }],
         },
      ])
      /* Legacy order lines of a deleted variant: they reference no variant
         id, so they must not turn live variants into husks. */
      prismaMock.orderItem.groupBy.mockResolvedValue([
         { variantId: null, _count: { _all: 2 } },
      ])

      await syncProductVariants(tx, 'p1', {
         options: [
            {
               id: 'opt1',
               title: 'رنگ',
               values: [{ id: 'val-black', value: 'مشکی' }],
            },
         ],
         variants: [{ id: 'v1', values: ['مشکی'] }],
      })

      expect(
         prismaMock.productVariant.updateMany
      ).not.toHaveBeenCalled()
      expect(prismaMock.productVariant.deleteMany).not.toHaveBeenCalled()
   })

   it('rejects a variant whose value count does not match the axes', async () => {
      prismaMock.productOption.findMany.mockResolvedValue([colorOption])

      await expectSyncCode(
         syncProductVariants(tx, 'p1', {
            options: [
               {
                  id: 'opt1',
                  title: 'رنگ',
                  values: [{ id: 'val-black', value: 'مشکی' }],
               },
            ],
            variants: [{ values: ['مشکی', 'سفید'] }],
         }),
         'VARIANT_SHAPE'
      )
   })

   it('does not look for required attributes when the product will not be published', async () => {
      /* A draft may be incomplete; that is what a draft is. Skipping the query
         entirely also keeps an incomplete product from costing a lookup on
         every autosave. */
      const missing = await findPublishGateViolations(tx, 'p1', {
         resultingStatus: 'DRAFT',
         categoryIds: ['cat-1'],
      })

      expect(missing).toEqual([])
      expect(prismaMock.categoryAttribute.findMany).not.toHaveBeenCalled()
   })

   it('judges a published product against the categories the save leaves', async () => {
      /* The save moves the product to `cat-new`. A required attribute linked
         to `cat-old` must no longer block it, and one linked to `cat-new` must
         — the gate reads the resulting categories, not the stored ones. */
      prismaMock.category.findMany.mockResolvedValue([
         { id: 'cat-new', parentId: null },
         { id: 'cat-old', parentId: null },
      ])
      prismaMock.attributeDefinition.findMany.mockResolvedValue([])
      prismaMock.categoryAttribute.findMany.mockResolvedValue([
         {
            categoryId: 'cat-old',
            attributeId: 'stale',
            isRequired: true,
            sortOrder: 0,
            attribute: {
               id: 'stale',
               name: 'قدیمی',
               key: 'stale',
               type: 'TEXT',
               unit: null,
               isRequired: true,
               isActive: true,
               isGlobal: false,
               isFilterable: false,
               showOnProductPage: true,
               groupId: null,
            },
         },
         {
            categoryId: 'cat-new',
            attributeId: 'fresh',
            isRequired: true,
            sortOrder: 0,
            attribute: {
               id: 'fresh',
               name: 'تازه',
               key: 'fresh',
               type: 'TEXT',
               unit: null,
               isRequired: true,
               isActive: true,
               isGlobal: false,
               isFilterable: false,
               showOnProductPage: true,
               groupId: null,
            },
         },
      ])
      prismaMock.productAttributeValue.groupBy.mockResolvedValue([])

      await expect(
         findPublishGateViolations(tx, 'p1', {
            resultingStatus: 'PUBLISHED',
            categoryIds: ['cat-new'],
         })
      ).resolves.toEqual(['تازه'])
   })

   it('inherits the parent category’s requirement through the gate', async () => {
      prismaMock.category.findMany.mockResolvedValue([
         { id: 'parent', parentId: null },
         { id: 'child', parentId: 'parent' },
      ])
      prismaMock.attributeDefinition.findMany.mockResolvedValue([])
      prismaMock.categoryAttribute.findMany.mockResolvedValue([
         {
            categoryId: 'parent',
            attributeId: 'a-parent',
            isRequired: true,
            sortOrder: 0,
            attribute: {
               id: 'a-parent',
               name: 'وزن',
               key: 'weight',
               type: 'NUMBER',
               unit: 'گرم',
               isRequired: true,
               isActive: true,
               isGlobal: false,
               isFilterable: false,
               showOnProductPage: true,
               groupId: null,
            },
         },
      ])
      prismaMock.productAttributeValue.groupBy.mockResolvedValue([])

      await expect(
         findPublishGateViolations(tx, 'p1', {
            resultingStatus: 'PUBLISHED',
            categoryIds: ['child'],
         })
      ).resolves.toEqual(['وزن'])
   })

   it('reports nothing for a published product whose categories demand nothing', async () => {
      prismaMock.categoryAttribute.findMany.mockResolvedValue([])

      await expect(
         findPublishGateViolations(tx, 'p1', {
            resultingStatus: 'PUBLISHED',
            categoryIds: ['cat-1'],
         })
      ).resolves.toEqual([])
   })

   it('rejects duplicate combinations reported by the planner', async () => {
      prismaMock.productOption.findMany.mockResolvedValue([colorOption])

      await expectSyncCode(
         syncProductVariants(tx, 'p1', {
            options: [
               {
                  id: 'opt1',
                  title: 'رنگ',
                  values: [{ id: 'val-black', value: 'مشکی' }],
               },
            ],
            variants: [{ values: ['مشکی'] }, { values: ['مشکی'] }],
         }),
         'VARIANT_DUPLICATE_COMBINATION'
      )
   })
})
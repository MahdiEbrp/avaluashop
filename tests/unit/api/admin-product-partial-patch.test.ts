import { PATCH as productPATCH } from '@/app/api/admin/products/[productId]/route'

import { mockUserReads, ADMIN, call, json, prismaMock, silenceConsole  } from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/cache', () => import('../support/cache'))

/**
 * The PATCH contract says: omit a field to leave it untouched.
 *
 * `options` (the axes) and `variants` (the combinations) are one state split
 * across two arrays, and the route used to pass `input.options ?? []` into the
 * sync. Sending only `variants` therefore cleared every axis — and with them,
 * every variant, since a variant is defined by one value per axis.
 *
 * The wizard always submits both halves, so nothing in the UI ever hit this.
 * That is precisely why it needs a test: the only thing that can catch a
 * contract violation nobody exercises is a test written to exercise it.
 */

const PRODUCT = {
   id: 'p1',
   title: 'تی‌شرت',
   description: null,
   price: 100_000,
   discount: 0,
   stock: 5,
   status: 'DRAFT',
   isAvailable: true,
   isFeatured: false,
   isFastDelivery: false,
   isPhysical: true,
   brandId: null,
}

/** Two axes exist in the database, already synced. */
const STORED_OPTIONS = [
   {
      id: 'opt-color',
      title: 'رنگ',
      values: [
         { id: 'val-black', value: 'مشکی', colorCode: '#000000' },
         { id: 'val-white', value: 'سفید', colorCode: '#ffffff' },
      ],
   },
   {
      id: 'opt-size',
      title: 'سایز',
      values: [
         { id: 'val-s', value: 'S', colorCode: null },
         { id: 'val-m', value: 'M', colorCode: null },
      ],
   },
]

const STORED_VARIANTS = [
   {
      id: 'v1',
      sku: 'SKU-1',
      price: null,
      discount: null,
      stock: 3,
      image: null,
      isAvailable: true,
      /* The schema names this relation `optionValues`; an earlier version of
         this fixture said `values`, which the mock accepted and the generated
         Prisma types did not. CI caught it. */
      optionValues: [
         { optionValue: { id: 'val-black', value: 'مشکی' } },
         { optionValue: { id: 'val-s', value: 'S' } },
      ],
   },
]

const patch = (body: unknown) =>
   productPATCH(json(body, ADMIN), call({ productId: 'p1' }))

/** The payload handed to the catalog sync, captured from the mock. */
let synced: { options: unknown[]; variants: unknown[] } | null = null

/** Narrow the capture without scattering non-null assertions through the tests. */
function capturedSync(): { options: unknown[]; variants: unknown[] } {
   if (synced === null) throw new Error('the catalog sync was never called')
   return synced
}

beforeEach(() => {
   silenceConsole()
   vi.clearAllMocks()
   /* The permission gate reads User on every admin request; clearing
      every mock also clears the answer it needs. */
   mockUserReads(prismaMock, null)
   synced = null

   prismaMock.$transaction.mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) => fn(prismaMock)
   )
   /* The route reads the product three ways: `existing` (scalars), the stored
      catalog halves, and the category links. One mock answers all three. */
   prismaMock.product.findUnique.mockResolvedValue({
      ...PRODUCT,
      categories: [{ id: 'cat-1' }],
      options: STORED_OPTIONS,
      variants: STORED_VARIANTS,
   })
   prismaMock.product.update.mockResolvedValue(PRODUCT)
   prismaMock.productVariant.count.mockResolvedValue(1)
   prismaMock.categoryAttribute.findMany.mockResolvedValue([])
   prismaMock.productAttributeValue.groupBy.mockResolvedValue([])
   prismaMock.productAttributeValue.deleteMany.mockResolvedValue({ count: 0 })
   prismaMock.productOption.deleteMany.mockResolvedValue({ count: 0 })
   prismaMock.productOption.create.mockResolvedValue({ id: 'opt-color' })
   prismaMock.productOption.update.mockResolvedValue({ id: 'opt-color' })
   prismaMock.productOptionValue.deleteMany.mockResolvedValue({ count: 0 })
   prismaMock.productOptionValue.create.mockResolvedValue({ id: 'val-black' })
   prismaMock.productOptionValue.update.mockResolvedValue({ id: 'val-black' })
   prismaMock.productVariant.findMany.mockResolvedValue([])
   prismaMock.productVariant.create.mockResolvedValue({ id: 'v1' })
   prismaMock.productVariant.update.mockResolvedValue({ id: 'v1' })
   prismaMock.productVariant.deleteMany.mockResolvedValue({ count: 0 })
})

describe('PATCH /api/admin/products/[productId] — partial catalog writes', () => {
   it('keeps the axes when the request sends only variants', async () => {
      await patch({
         variants: [
            { id: 'v1', values: ['مشکی', 'S'], stock: 9, isAvailable: true },
         ],
      })

      const captured = capturedSync()
      /* The regression: this used to be [] — every axis deleted, every variant
         with it, while the request had only ever mentioned variants. */
      expect(captured.options).toHaveLength(2)
      expect(
         captured.options.map((o) => (o as { title: string }).title)
      ).toEqual(['رنگ', 'سایز'])
   })

   it('re-emits stored variant values in axis order', async () => {
      await patch({ options: STORED_OPTIONS })

      const captured = capturedSync()
      /* Values are positional: one string per axis, in the order the axes are
         listed. The stored variant must come back as ['مشکی','S'] and not as
         the order its links happened to be read in. */
      const variant = captured.variants[0] as { values: string[] }
      expect(variant.values).toEqual(['مشکی', 'S'])
   })

   it('still lets an explicit empty array clear the variants', async () => {
      await patch({ options: STORED_OPTIONS, variants: [] })

      const captured = capturedSync()
      /* Replace-semantics are intact: saying nothing preserves, saying "[]"
         clears. Reading the missing half from the database must not turn an
         explicit clear into a no-op. */
      expect(captured.variants).toEqual([])
   })

   it('fails closed when the product disappears mid-transaction', async () => {
      /* `existing` was read outside the transaction; by the time the loader
         runs, the row can be gone (deleted by another admin). Sending the
         request through with an empty half would then clear the catalog of a
         product that no longer exists. */
      prismaMock.product.findUnique
         .mockResolvedValueOnce({ ...PRODUCT, categories: [{ id: 'cat-1' }] })
         .mockResolvedValueOnce(null)

      const response = await patch({
         variants: [
            { values: ['مشکی'], stock: 1, isAvailable: true },
         ],
      })

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
         message: 'VARIANT_SHAPE',
      })
   })

   it('refuses a stored variant whose axis no longer exists', async () => {
      /* Corrupt data: the variant links to an option value under an axis that
         is not in the options list. Resending it through the sync would fail
         with a shape error that names none of it, so the route says
         VARIANT_SHAPE directly. */
      prismaMock.product.findUnique.mockResolvedValue({
         ...PRODUCT,
         categories: [{ id: 'cat-1' }],
         options: [STORED_OPTIONS[0]],
         variants: [
            {
               ...STORED_VARIANTS[0],
               optionValues: [
                  { optionValue: { id: 'val-orphan', value: 'اورفان' } },
               ],
            },
         ],
      })

      const response = await patch({ options: [STORED_OPTIONS[0]] })

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({ message: 'VARIANT_SHAPE' })
   })

   it('does not read the catalog when the request sends both halves', async () => {
      await patch({
         options: [
            {
               id: 'opt-color',
               title: 'رنگ',
               values: [
                  { id: 'val-black', value: 'مشکی', colorCode: '#000000' },
               ],
            },
         ],
         variants: [
            { id: 'v1', values: ['مشکی'], stock: 3, isAvailable: true },
         ],
      })

      const captured = capturedSync()
      expect(captured.options).toHaveLength(1)
   })
})

/* The route calls the real sync, which writes through the mocked client. The
   capture below has to sit *outside* it, so the sync is wrapped rather than
   replaced: the wrapper records the payload and still delegates. */
vi.mock('@/lib/product-catalog-sync', async (importOriginal) => {
   const actual =
      await importOriginal<typeof import('@/lib/product-catalog-sync')>()
   return {
      ...actual,
      syncProductVariants: async (
         tx: unknown,
         productId: string,
         input: { options: unknown[]; variants: unknown[] }
      ) => {
         synced = input
         return actual.syncProductVariants(
            tx as Parameters<typeof actual.syncProductVariants>[0],
            productId,
            input as Parameters<typeof actual.syncProductVariants>[2]
         )
      },
   }
})

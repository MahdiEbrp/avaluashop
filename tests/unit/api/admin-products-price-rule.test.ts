import { POST as productsPOST } from '@/app/api/admin/products/route'
import { PATCH as productPATCH } from '@/app/api/admin/products/[productId]/route'

import { mockUserReads,
   ADMIN,
   call,
   json,
   prismaMock,
   silenceConsole,
 } from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/cache', () => import('../support/cache'))

/**
 * Where the price rule lives on each write path, and why the distinction is
 * worth pinning.
 *
 * `POST /api/admin/products` enforces `discount <= price` inside its Zod
 * schema (`.refine`), so an over-discount is a `400 INVALID_PRODUCT` before any
 * query runs. `PATCH` takes a *partial* body, where Zod cannot see the
 * effective pair — submitting only `price` still has to be judged against the
 * stored `discount` — so it compares in the handler and answers
 * `DISCOUNT_EXCEEDS_PRICE`.
 *
 * Two different codes for one rule is defensible (the shapes differ), but the
 * two paths once enforced it differently in a way that mattered: this suite
 * exists because the create route looked unguarded during review. The tests
 * below record what each path actually does, so a future change to either is a
 * deliberate decision rather than a silent divergence: both must reject, and
 * neither may reach the database.
 */
const productBody = (over: Record<string, unknown> = {}) => ({
   title: 'گوشی',
   images: ['/products/phone.webp'],
   price: 1000,
   discount: 0,
   stock: 5,
   brandId: 'brand-1',
   categoryIds: ['cat-1'],
   ...over,
})

const stubCreateDependencies = () => {
   prismaMock.brand.findUnique.mockResolvedValue({ id: 'brand-1' })
   prismaMock.category.findMany.mockResolvedValue([{ id: 'cat-1' }])
   prismaMock.product.create.mockResolvedValue({ id: 'prod-new' })
   prismaMock.$transaction.mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) => fn(prismaMock)
   )
}

beforeEach(() => {
   silenceConsole()
   vi.clearAllMocks()
   /* The permission gate reads User on every admin request; clearing
      every mock also clears the answer it needs. */
   mockUserReads(prismaMock, null)
})

describe('POST /api/admin/products — the schema owns the rule', () => {
   it('refuses a discount above the price before any query runs', async () => {
      stubCreateDependencies()

      const response = await productsPOST(
         json(productBody({ price: 1000, discount: 1200 }), ADMIN)
      )

      expect(response.status).toBe(400)
      /* The Zod route, not the handler comparison: the schema's `.refine`
         fires first, which is why no `product.create` is attempted. */
      await expect(response.json()).resolves.toEqual({
         message: 'INVALID_PRODUCT',
      })
      expect(prismaMock.brand.findUnique).not.toHaveBeenCalled()
      expect(prismaMock.product.create).not.toHaveBeenCalled()
   })

   it('refuses a negative discount, which the field schema rejects on its own', async () => {
      stubCreateDependencies()

      const response = await productsPOST(
         json(productBody({ price: 1000, discount: -1 }), ADMIN)
      )

      expect(response.status).toBe(400)
      expect(prismaMock.product.create).not.toHaveBeenCalled()
   })

   it('accepts a legitimate discount and creates the product', async () => {
      stubCreateDependencies()

      const response = await productsPOST(
         json(productBody({ price: 1000, discount: 250 }), ADMIN)
      )

      expect(response.status).toBe(201)
      expect(prismaMock.product.create).toHaveBeenCalled()
   })

   it('accepts a 100% discount, the exact boundary the DB CHECK allows', async () => {
      stubCreateDependencies()

      const response = await productsPOST(
         json(productBody({ price: 1000, discount: 1000 }), ADMIN)
      )

      expect(response.status).toBe(201)
   })
})

const existing = (over: Record<string, unknown> = {}) => ({
   id: 'prod-1',
   price: 1000,
   discount: 0,
   stock: 5,
   status: 'PUBLISHED',
   ...over,
})

describe('PATCH /api/admin/products/:id — the handler owns the rule', () => {
   it('judges a partial patch against the EFFECTIVE pair, not the submitted field', async () => {
      prismaMock.product.findUnique.mockResolvedValue(existing({ discount: 900 }))

      /* Only `price` is submitted; the stored discount (900) still applies, so
         the effective pair is 800/900 and must be refused. This is the case a
         Zod schema over the partial body cannot express. */
      const response = await productPATCH(
         json({ price: 800 }, ADMIN),
         call({ productId: 'prod-1' })
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
         message: 'DISCOUNT_EXCEEDS_PRICE',
      })
   })

   it('answers INVALID_PRODUCT for a negative price, before the comparison', async () => {
      prismaMock.product.findUnique.mockResolvedValue(existing({ discount: -5 }))

      /* `price` is `positive()` in the patch schema, so a negative one is a
         schema failure. `findPriceRuleViolation`'s NEGATIVE_AMOUNT branch is
         therefore unreachable from this route and is covered directly in
         tests/unit/lib/hardening.test.ts instead of being faked here. */
      const response = await productPATCH(
         json({ price: -10 }, ADMIN),
         call({ productId: 'prod-1' })
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
         message: 'INVALID_PRODUCT',
      })
   })

   it('accepts a patch that keeps the effective pair legal', async () => {
      prismaMock.product.findUnique
         /* The pre-read that resolves the effective pair... */
         .mockResolvedValueOnce(existing({ discount: 100 }))
         /* ...the category re-read for the required-attribute check... */
         .mockResolvedValueOnce({ categories: [] })
         /* ...and the refreshed response body. */
         .mockResolvedValueOnce({ id: 'prod-1', price: 1200 })
      prismaMock.$transaction.mockImplementation(
         async (fn: (tx: unknown) => Promise<unknown>) => fn(prismaMock)
      )
      prismaMock.product.update.mockResolvedValue({ id: 'prod-1' })

      const response = await productPATCH(
         json({ price: 1200 }, ADMIN),
         call({ productId: 'prod-1' })
      )

      expect(response.status).toBe(200)
   })
})

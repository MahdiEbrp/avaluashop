import { PATCH as productPATCH } from '@/app/api/admin/products/[productId]/route'

import { mockUserReads, ADMIN, call, json, prismaMock, silenceConsole  } from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/cache', () => import('../support/cache'))

/**
 * A SKU collision is the one unique-constraint failure an admin can cause by
 * typing. It used to reach the generic catch and become a 500 — "the server
 * broke" — for a problem the admin could fix by changing one field.
 *
 * The database is the only authority here: a pre-flight SELECT cannot see a
 * concurrent save, so the conflict is caught at the write that lost.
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

const patch = (body: unknown) =>
   productPATCH(json(body, ADMIN), call({ productId: 'p1' }))

beforeEach(() => {
   silenceConsole()
   vi.clearAllMocks()
   /* The permission gate reads User on every admin request; clearing
      every mock also clears the answer it needs. */
   mockUserReads(prismaMock, null)
   prismaMock.$transaction.mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) => fn(prismaMock)
   )
   prismaMock.product.findUnique.mockResolvedValue({
      ...PRODUCT,
      categories: [{ id: 'cat-1' }],
      options: [],
      variants: [],
   })
   prismaMock.productVariant.count.mockResolvedValue(0)
   prismaMock.categoryAttribute.findMany.mockResolvedValue([])
   prismaMock.productAttributeValue.groupBy.mockResolvedValue([])
})

describe('PATCH /api/admin/products/[productId] — SKU conflicts', () => {
   it('answers 409, not 500, when the unique index rejects the SKU', async () => {
      /* Shaped like Prisma's error without importing the class: the route must
         recognise it structurally, because the edge runtime does not always
         carry the generated error type. */
      const conflict = Object.assign(new Error('Unique constraint failed'), {
         code: 'P2002',
         meta: { target: ['sku'] },
      })
      prismaMock.$transaction.mockRejectedValue(conflict)

      const response = await patch({
         variants: [
            { values: ['مشکی'], sku: 'TAKEN-SKU', stock: 1, isAvailable: true },
         ],
      })

      expect(response.status).toBe(409)
      await expect(response.json()).resolves.toEqual({
         message: 'SKU_ALREADY_EXISTS',
      })
   })

   it('keeps answering 500 for an unrelated failure', async () => {
      prismaMock.$transaction.mockRejectedValue(
         Object.assign(new Error('connection lost'), { code: 'P1001' })
      )

      const response = await patch({ title: 'نام تازه' })

      /* The point of the previous test is that the 409 is specific. If every
         error became a conflict, the distinction would be worthless. */
      expect(response.status).toBe(500)
   })
})

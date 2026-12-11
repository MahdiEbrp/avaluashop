import { DELETE as productDELETE } from '@/app/api/admin/products/[productId]/route'

import { mockUserReads, ADMIN, prismaMock, silenceConsole  } from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/cache', () => import('../support/cache'))

/**
 * The HTTP half of the delete policy.
 *
 * `tests/unit/lib/product-lifecycle.test.ts` proves the predicate and
 * `tests/unit/scripts/product-delete-policy.test.ts` proves the foreign key.
 * Neither proves the route asks the right question — which is where the bug
 * lived: the route counted four kinds of reference together, so a single
 * abandoned cart line turned a delete into an archive.
 *
 * The two behaviours to pin are opposite, so a wrong change fails one of them:
 * a product held only by intent must be **deleted** (with the intent rows
 * cleaned up), and a product held by history must be **archived**.
 */

const params = (id: string) => ({ params: Promise.resolve({ productId: id }) })

const del = () =>
   productDELETE(
      new Request('http://localhost/api/admin/products/p1', {
         method: 'DELETE',
         headers: ADMIN,
      }),
      params('p1')
   )

const found = () => {
   prismaMock.product.findUnique.mockResolvedValue({
      id: 'p1',
      title: 'گوشی',
      status: 'PUBLISHED',
   })
}

const counts = (over: {
   orders?: number
   reviews?: number
   cartItems?: number
   wishlists?: number
}) => {
   prismaMock.orderItem.count.mockResolvedValue(over.orders ?? 0)
   prismaMock.productReview.count.mockResolvedValue(over.reviews ?? 0)
   prismaMock.cartItem.count.mockResolvedValue(over.cartItems ?? 0)
   prismaMock.user.count.mockResolvedValue(over.wishlists ?? 0)
}

beforeEach(() => {
   silenceConsole()
   vi.clearAllMocks()
   /* The permission gate reads User on every admin request; clearing
      every mock also clears the answer it needs. */
   mockUserReads(prismaMock, null)
   prismaMock.$transaction.mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) => fn(prismaMock)
   )
})

describe('DELETE /api/admin/products/[productId] — intent versus history', () => {
   it('deletes a product that only sits in carts, instead of archiving it', async () => {
      found()
      counts({ cartItems: 2 })
      prismaMock.user.findMany.mockResolvedValue([])
      prismaMock.product.delete.mockResolvedValue({ id: 'p1' })

      const response = await del()

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({ deleted: true })
      /* The cart lines go with it; leaving them would be both the RESTRICT
         failure and a dangling reference. */
      expect(prismaMock.cartItem.deleteMany).toHaveBeenCalledWith({
         where: { productId: 'p1' },
      })
      expect(prismaMock.product.update).not.toHaveBeenCalled()
   })

   it('disconnects every wishlist holder, because the join has no cascade', async () => {
      found()
      counts({ wishlists: 2 })
      prismaMock.user.findMany.mockResolvedValue([{ id: 'u1' }, { id: 'u2' }])
      prismaMock.product.delete.mockResolvedValue({ id: 'p1' })

      await del()

      expect(prismaMock.user.update).toHaveBeenCalledTimes(2)
      expect(prismaMock.user.update).toHaveBeenCalledWith(
         expect.objectContaining({
            where: { id: 'u1' },
            data: { wishlist: { disconnect: { id: 'p1' } } },
         })
      )
   })

   it('archives when the product has order lines', async () => {
      found()
      counts({ orders: 1, cartItems: 5 })
      prismaMock.product.update.mockResolvedValue({
         id: 'p1',
         isAvailable: false,
         stock: 0,
         status: 'ARCHIVED',
      })

      const response = await del()

      await expect(response.json()).resolves.toMatchObject({ archived: true })
      expect(prismaMock.product.delete).not.toHaveBeenCalled()
      /* Intent rows are not deleted by an archive: the product is still there,
         so a cart or wishlist may still hold it. */
      expect(prismaMock.cartItem.deleteMany).not.toHaveBeenCalled()
   })

   it('archives when the product has reviews', async () => {
      found()
      counts({ reviews: 1 })
      prismaMock.product.update.mockResolvedValue({
         id: 'p1',
         isAvailable: false,
         stock: 0,
         status: 'ARCHIVED',
      })

      const response = await del()

      await expect(response.json()).resolves.toMatchObject({ archived: true })
   })

   it('records the absent history so the trail explains the archive', async () => {
      found()
      counts({ orders: 3, reviews: 0, cartItems: 1 })
      prismaMock.product.update.mockResolvedValue({
         id: 'p1',
         isAvailable: false,
         stock: 0,
         status: 'ARCHIVED',
      })

      await del()

      const data = prismaMock.auditLog.create.mock.calls.at(-1)?.[0].data as {
         metadata: Record<string, unknown>
      }
      expect(data.metadata).toMatchObject({
         reason: 'REFERENCED_BY_HISTORY',
         references: { orders: 3, reviews: 0 },
         orphanedIntent: { cartItems: 1, wishlists: 0 },
      })
   })

   it('records what the delete removed, since the counts vanish with it', async () => {
      found()
      counts({ cartItems: 4, wishlists: 1 })
      prismaMock.user.findMany.mockResolvedValue([{ id: 'u1' }])
      prismaMock.product.delete.mockResolvedValue({ id: 'p1' })

      await del()

      const data = prismaMock.auditLog.create.mock.calls.at(-1)?.[0].data as {
         action: string
         metadata: Record<string, unknown>
      }
      expect(data.action).toBe('PRODUCT_DELETE')
      expect(data.metadata).toMatchObject({
         title: 'گوشی',
         removedIntent: { cartItems: 4, wishlists: 1 },
      })
   })

   it('deletes a product with no references at all', async () => {
      found()
      counts({})
      prismaMock.user.findMany.mockResolvedValue([])
      prismaMock.product.delete.mockResolvedValue({ id: 'p1' })

      const response = await del()

      await expect(response.json()).resolves.toEqual({ deleted: true })
   })

   it('still 404s a missing product without touching anything', async () => {
      prismaMock.product.findUnique.mockResolvedValue(null)

      const response = await del()

      expect(response.status).toBe(404)
      expect(prismaMock.product.delete).not.toHaveBeenCalled()
      expect(prismaMock.cartItem.deleteMany).not.toHaveBeenCalled()
   })
})

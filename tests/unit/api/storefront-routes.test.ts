import { GET as cartGET, POST as cartPOST } from '@/app/api/cart/route'
import { GET as healthGET } from '@/app/api/health/route'
import { GET as orderGET } from '@/app/api/orders/[orderId]/route'
import { GET as ordersGET, POST as ordersPOST } from '@/app/api/orders/route'
import { GET as productGET } from '@/app/api/products/[productId]/route'
import { GET as productsGET } from '@/app/api/products/route'

import {
   USER,
   bodyOf,
   call,
   get,
   json,
   prismaMock,
   silenceConsole,
} from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

/* The cart's sale gate needs both flags: `isAvailable` alone is not enough. */
const SELLABLE_PRODUCT = { id: 'p1', isAvailable: true, status: 'PUBLISHED' }

const cachedProducts = vi.fn(() => Promise.resolve('[]'))

vi.mock('@/lib/catalog', async () => {
   const actual =
      await vi.importActual<typeof import('@/lib/catalog')>('@/lib/catalog')

   return { ...actual, getProductsJson: () => cachedProducts() }
})

beforeEach(() => {
   silenceConsole()
})

describe('GET /api/health', () => {
   it('reports reachable with no cache headers', async () => {
      const response = await healthGET()

      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('no-store')
      await expect(response.json()).resolves.toMatchObject({
         status: 'success',
         database: 'reachable',
      })
   })

   it('answers 503 when the database is unreachable', async () => {
      prismaMock.$queryRaw.mockRejectedValue(new Error('down'))

      const response = await healthGET()

      expect(response.status).toBe(503)
      await expect(response.json()).resolves.toEqual({
         status: 'fail',
         database: 'unreachable',
      })
   })
})

describe('GET /api/products', () => {
   it('serves the cached payload as private JSON', async () => {
      cachedProducts.mockResolvedValueOnce('[{"id":"p1"}]')

      const response = await productsGET()

      expect(response.status).toBe(200)
      expect(response.headers.get('content-type')).toBe('application/json')
      expect(response.headers.get('cache-control')).toBe(
         'private, max-age=0, must-revalidate'
      )
      await expect(response.text()).resolves.toBe('[{"id":"p1"}]')
   })

   it('answers 500 when the cache read fails', async () => {
      cachedProducts.mockRejectedValueOnce(new Error('boom'))

      const response = await productsGET()

      expect(response.status).toBe(500)
      await expect(response.text()).resolves.toBe('Internal error')
   })
})

describe('GET /api/products/[productId]', () => {
   it('rejects an empty id', async () => {
      const response = await productGET(get(), call({ productId: '' }))

      expect(response.status).toBe(400)
      expect(await response.text()).toBe('Product id is required')
   })

   it('returns the product with its relations', async () => {
      prismaMock.product.findFirst.mockResolvedValue({ id: 'p1' })

      const response = await productGET(get(), call({ productId: 'p1' }))

      await expect(response.json()).resolves.toEqual({ id: 'p1' })
      expect(prismaMock.product.findFirst).toHaveBeenCalledWith({
         where: { id: 'p1', status: 'PUBLISHED' },
         include: { categories: true, brand: true },
      })
   })

   it('answers 404 for a draft, archived or unknown product', async () => {
      prismaMock.product.findFirst.mockResolvedValue(null)

      const response = await productGET(get(), call({ productId: 'x' }))

      expect(response.status).toBe(404)
      await expect(response.text()).resolves.toBe('Product not found')
   })

   it('answers 500 when the query fails', async () => {
      prismaMock.product.findFirst.mockRejectedValue(new Error('down'))

      const productGETResult = await productGET(get(), call({ productId: 'x' }))
      expect(productGETResult.status).toBe(500)
   })
})

describe('/api/cart', () => {
   it('GET rejects an anonymous caller', async () => {
      const response = await cartGET(get())

      expect(response.status).toBe(401)
      await expect(response.json()).resolves.toMatchObject({
         message: 'UNAUTHORIZED',
      })
   })

   it('GET returns the cart', async () => {
      prismaMock.cart.findUnique.mockResolvedValue({
         userId: 'user-1',
         items: [],
      })

      const response = await cartGET(get(USER))

      await expect(response.json()).resolves.toEqual({
         userId: 'user-1',
         items: [],
      })
   })

   it('GET synthesises an empty cart for a first-time visitor', async () => {
      prismaMock.cart.findUnique.mockResolvedValue(null)

      const response = await cartGET(get(USER))

      await expect(response.json()).resolves.toEqual({
         userId: 'user-1',
         items: [],
      })
   })

   it('GET folds the variant option values into a display title', async () => {
      prismaMock.cart.findUnique.mockResolvedValue({
         userId: 'user-1',
         items: [
            {
               productId: 'p1',
               count: 1,
               variant: {
                  id: 'v1',
                  price: null,
                  optionValues: [
                     { optionValue: { value: 'مشکی' } },
                     { optionValue: { value: '۲۵۶GB' } },
                  ],
               },
            },
         ],
      })

      const response = await cartGET(get(USER))
      const body = (await response.json()) as {
         items: { variant?: { id?: string; title?: string } }[]
      }

      expect(response.status).toBe(200)
      expect(body.items[0].variant).toMatchObject({
         id: 'v1',
         title: 'مشکی / ۲۵۶GB',
      })
   })

   it('GET answers 500 on a database failure', async () => {
      prismaMock.cart.findUnique.mockRejectedValue(new Error('down'))

      const cartGETResult = await cartGET(get(USER))
      expect(cartGETResult.status).toBe(500)
   })

   it('POST rejects an anonymous caller', async () => {
      const cartPOSTResult = await cartPOST(json({ productId: 'p1', count: 1 }))
      expect(cartPOSTResult.status).toBe(401)
   })

   it('POST rejects a malformed line with 400', async () => {
      const response = await cartPOST(json({ productId: '', count: -1 }, USER))

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toMatchObject({
         message: 'INVALID CART LINE',
      })
   })

   it('POST removes the line when count is zero', async () => {
      prismaMock.cartItem.deleteMany.mockResolvedValue({ count: 1 })
      prismaMock.cart.findUnique.mockResolvedValue({
         userId: 'user-1',
         items: [],
      })

      const response = await cartPOST(json({ productId: 'p1', count: 0 }, USER))

      expect(response.status).toBe(200)
      expect(prismaMock.cartItem.deleteMany).toHaveBeenCalledWith({
         where: { cartId: 'user-1', productId: 'p1', variantId: null },
      })
      expect(prismaMock.cart.upsert).not.toHaveBeenCalled()
   })

   it('POST answers 404 for an unbuyable product', async () => {
      prismaMock.product.findFirst.mockResolvedValue(null)

      const response = await cartPOST(json({ productId: 'p1', count: 2 }, USER))

      expect(response.status).toBe(404)
      await expect(response.json()).resolves.toMatchObject({
         message: 'PRODUCT NOT AVAILABLE',
      })
   })

   /*
    * Publication state and the owner's availability toggle are independent in
    * `prisma/schema.prisma`, so a DRAFT/ARCHIVED product keeps `isAvailable`.
    * Before the shared gate existed the cart only tested `isAvailable`, which
    * let an unpublished product into the cart and leaked its catalogue data
    * through the cart response until checkout finally rejected it.
    */
   it.each([
      ['a DRAFT product', { id: 'p1', isAvailable: true, status: 'DRAFT' }],
      ['an ARCHIVED product', { id: 'p1', isAvailable: true, status: 'ARCHIVED' }],
      ['an unavailable product', { id: 'p1', isAvailable: false, status: 'PUBLISHED' }],
   ])('POST refuses %s', async (_label, product) => {
      prismaMock.product.findFirst.mockResolvedValue(product)

      const response = await cartPOST(json({ productId: 'p1', count: 2 }, USER))

      expect(response.status).toBe(404)
      await expect(response.json()).resolves.toMatchObject({
         message: 'PRODUCT NOT AVAILABLE',
      })
      expect(prismaMock.cart.upsert).not.toHaveBeenCalled()
      expect(prismaMock.cartItem.create).not.toHaveBeenCalled()
   })

   it('POST reads status instead of filtering it, so a draft is a 404 not a leak', async () => {
      prismaMock.product.findFirst.mockResolvedValue(SELLABLE_PRODUCT)
      prismaMock.cart.upsert.mockResolvedValue({})
      prismaMock.cartItem.findFirst.mockResolvedValue({ id: 'ci1' })
      prismaMock.cartItem.update.mockResolvedValue({})
      prismaMock.cart.findUnique.mockResolvedValue({ userId: 'user-1', items: [] })

      await cartPOST(json({ productId: 'p1', count: 1 }, USER))

      expect(prismaMock.product.findFirst).toHaveBeenCalledWith({
         where: { id: 'p1' },
         select: { id: true, isAvailable: true, status: true },
      })
   })

   it('POST creates the line and returns the refreshed cart', async () => {
      prismaMock.product.findFirst.mockResolvedValue(SELLABLE_PRODUCT)
      prismaMock.cart.upsert.mockResolvedValue({})
      prismaMock.cartItem.findFirst.mockResolvedValue(null)
      prismaMock.cartItem.create.mockResolvedValue({})
      prismaMock.cart.findUnique.mockResolvedValue({
         userId: 'user-1',
         items: [{ product: { id: 'p1' }, count: 2 }],
      })

      const response = await cartPOST(json({ productId: 'p1', count: 2 }, USER))
      const body = await bodyOf(response)

      expect(response.status).toBe(200)
      expect(body).toMatchObject({ userId: 'user-1' })
      expect(prismaMock.cart.upsert).toHaveBeenCalledWith({
         where: { userId: 'user-1' },
         create: {
            user: { connect: { id: 'user-1' } },
            items: { create: { productId: 'p1', count: 2, variantId: null } },
         },
         update: {},
      })
      expect(prismaMock.cartItem.findFirst).toHaveBeenCalledWith({
         where: { cartId: 'user-1', productId: 'p1', variantId: null },
         select: { id: true },
      })
      expect(prismaMock.cartItem.create).toHaveBeenCalledWith({
         data: { cartId: 'user-1', productId: 'p1', variantId: null, count: 2 },
      })
   })

   it('POST updates the existing line instead of duplicating it', async () => {
      prismaMock.product.findFirst.mockResolvedValue(SELLABLE_PRODUCT)
      prismaMock.cart.upsert.mockResolvedValue({})
      prismaMock.cartItem.findFirst.mockResolvedValue({ id: 'ci1' })
      prismaMock.cartItem.update.mockResolvedValue({})
      prismaMock.cart.findUnique.mockResolvedValue({
         userId: 'user-1',
         items: [],
      })

      const response = await cartPOST(json({ productId: 'p1', count: 3 }, USER))

      expect(response.status).toBe(200)
      expect(prismaMock.cartItem.update).toHaveBeenCalledWith({
         where: { id: 'ci1' },
         data: { count: 3 },
      })
      expect(prismaMock.cartItem.create).not.toHaveBeenCalled()
   })

   it('POST accepts a line for a variant that belongs to the product', async () => {
      prismaMock.product.findFirst.mockResolvedValue(SELLABLE_PRODUCT)
      prismaMock.productVariant.findFirst.mockResolvedValue({ id: 'v1' })
      prismaMock.cart.upsert.mockResolvedValue({})
      prismaMock.cartItem.findFirst.mockResolvedValue(null)
      prismaMock.cartItem.create.mockResolvedValue({})
      prismaMock.cart.findUnique.mockResolvedValue({
         userId: 'user-1',
         items: [],
      })

      const response = await cartPOST(
         json({ productId: 'p1', count: 1, variantId: 'v1' }, USER)
      )

      expect(response.status).toBe(200)
      expect(prismaMock.productVariant.findFirst).toHaveBeenCalledWith({
         where: { id: 'v1', productId: 'p1', isAvailable: true },
         select: { id: true },
      })
      expect(prismaMock.cartItem.create).toHaveBeenCalledWith({
         data: {
            cartId: 'user-1',
            productId: 'p1',
            variantId: 'v1',
            count: 1,
         },
      })
   })

   it('POST shapes the refreshed cart lines the same way', async () => {
      prismaMock.product.findFirst.mockResolvedValue(SELLABLE_PRODUCT)
      prismaMock.productVariant.findFirst.mockResolvedValue({ id: 'v1' })
      prismaMock.cart.upsert.mockResolvedValue({})
      prismaMock.cartItem.findFirst.mockResolvedValue(null)
      prismaMock.cartItem.create.mockResolvedValue({})
      prismaMock.cart.findUnique.mockResolvedValue({
         userId: 'user-1',
         items: [
            {
               productId: 'p1',
               count: 1,
               variant: {
                  id: 'v1',
                  optionValues: [{ optionValue: { value: 'قرمز' } }],
               },
            },
         ],
      })

      const response = await cartPOST(
         json({ productId: 'p1', count: 1, variantId: 'v1' }, USER)
      )
      const body = (await response.json()) as {
         items: { variant?: { title?: string } }[]
      }

      expect(response.status).toBe(200)
      expect(body.items[0].variant?.title).toBe('قرمز')
   })

   it('POST answers 404 for a variant of another product', async () => {
      prismaMock.product.findFirst.mockResolvedValue(SELLABLE_PRODUCT)
      prismaMock.productVariant.findFirst.mockResolvedValue(null)

      const response = await cartPOST(
         json({ productId: 'p1', count: 1, variantId: 'v-forged' }, USER)
      )

      expect(response.status).toBe(404)
      await expect(response.json()).resolves.toMatchObject({
         message: 'VARIANT NOT AVAILABLE',
      })
      expect(prismaMock.cartItem.create).not.toHaveBeenCalled()
   })

   it('POST recovers when a concurrent submit wins the unique-key race', async () => {
      prismaMock.product.findFirst.mockResolvedValue(SELLABLE_PRODUCT)
      prismaMock.cart.upsert.mockResolvedValue({})
      prismaMock.cartItem.findFirst.mockResolvedValue(null)
      const p2002 = Object.assign(new Error('unique'), { code: 'P2002' })
      prismaMock.cartItem.create.mockRejectedValue(p2002)
      prismaMock.cartItem.findFirst.mockResolvedValueOnce(null).mockResolvedValue({ id: 'ci1' })
      prismaMock.cartItem.update.mockResolvedValue({})
      prismaMock.cart.findUnique.mockResolvedValue({
         userId: 'user-1',
         items: [],
      })

      const response = await cartPOST(json({ productId: 'p1', count: 2 }, USER))

      expect(response.status).toBe(200)
      expect(prismaMock.cartItem.update).toHaveBeenCalledWith({
         where: { id: 'ci1' },
         data: { count: 2 },
      })
   })

   it('POST returns an empty cart shape when the reload finds nothing', async () => {
      prismaMock.product.findFirst.mockResolvedValue(SELLABLE_PRODUCT)
      prismaMock.cart.findUnique.mockResolvedValue(null)

      const response = await cartPOST(json({ productId: 'p1', count: 1 }, USER))

      await expect(response.json()).resolves.toEqual({
         userId: 'user-1',
         items: [],
      })
   })

   it('POST answers 500 on a database failure', async () => {
      prismaMock.product.findFirst.mockRejectedValue(new Error('down'))

      const cartPOSTResult2 = await cartPOST(
         json({ productId: 'p1', count: 1 }, USER)
      )
      expect(cartPOSTResult2.status).toBe(500)
   })

   it('POST answers 403 for a banned account', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: true })

      const response = await cartPOST(json({ productId: 'p1', count: 1 }, USER))

      expect(response.status).toBe(403)
      expect(prismaMock.cartItem.create).not.toHaveBeenCalled()
   })

   it('POST rethrows non-unique write failures instead of masking them', async () => {
      prismaMock.product.findFirst.mockResolvedValue(SELLABLE_PRODUCT)
      prismaMock.cart.upsert.mockResolvedValue({})
      prismaMock.cartItem.findFirst.mockResolvedValue(null)
      prismaMock.cartItem.create.mockRejectedValue(new Error('disk full'))

      const response = await cartPOST(json({ productId: 'p1', count: 1 }, USER))

      /* Not a P2002 race → the write error propagates to the 500 handler. */
      expect(response.status).toBe(500)
      expect(prismaMock.cartItem.update).not.toHaveBeenCalled()
   })

   it('POST tolerates a race whose winner row vanished again', async () => {
      prismaMock.product.findFirst.mockResolvedValue(SELLABLE_PRODUCT)
      prismaMock.cart.upsert.mockResolvedValue({})
      prismaMock.cartItem.findFirst.mockResolvedValue(null)
      const p2002 = Object.assign(new Error('unique'), { code: 'P2002' })
      prismaMock.cartItem.create.mockRejectedValue(p2002)
      /* Recovery re-read finds nothing: the concurrent line was deleted
         between the failed insert and the re-read. */
      prismaMock.cartItem.findFirst.mockResolvedValue(null)
      prismaMock.cart.findUnique.mockResolvedValue({
         userId: 'user-1',
         items: [],
      })

      const response = await cartPOST(json({ productId: 'p1', count: 1 }, USER))

      expect(response.status).toBe(200)
      expect(prismaMock.cartItem.update).not.toHaveBeenCalled()
   })
})

describe('GET /api/orders', () => {
   it('rejects an anonymous caller', async () => {
      const ordersGETResult = await ordersGET(get())
      expect(ordersGETResult.status).toBe(401)
   })

   it('lists only the caller-facing order summary fields', async () => {
      const orderSummary = {
         id: 'o1',
         number: 42,
         createdAt: new Date('2026-10-01T10:00:00.000Z'),
         payable: 261.6,
         isPaid: true,
      }
      prismaMock.order.findMany.mockResolvedValue([orderSummary])

      const response = await ordersGET(get(USER))

      await expect(response.json()).resolves.toEqual([
         { ...orderSummary, createdAt: orderSummary.createdAt.toISOString() },
      ])
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      expect(prismaMock.order.findMany).toHaveBeenCalledWith({
         where: { userId: 'user-1' },
         select: {
            id: true,
            number: true,
            createdAt: true,
            payable: true,
            isPaid: true,
         },
         orderBy: { createdAt: 'desc' },
      })
   })

   it('answers 500 on a database failure', async () => {
      prismaMock.order.findMany.mockRejectedValue(new Error('down'))

      const ordersGETResult2 = await ordersGET(get(USER))
      expect(ordersGETResult2.status).toBe(500)
   })
})

describe('POST /api/orders', () => {
   const cart = {
      items: [
         {
            count: 2,
            productId: 'p1',
            variantId: null,
            variant: null,
            product: {
               price: 100,
               discount: 5,
               stock: 10,
               isAvailable: true,
               status: 'PUBLISHED',
               _count: { variants: 0 },
            },
         },
         {
            count: 1,
            productId: 'p2',
            variantId: null,
            variant: null,
            product: {
               price: 50,
               discount: 0,
               stock: 3,
               isAvailable: true,
               status: 'PUBLISHED',
               _count: { variants: 0 },
            },
         },
      ],
   }

   /* Every request now has to clear the address-ownership gate first. */
   const stubSuccess = () => {
      prismaMock.address.findFirst.mockResolvedValue({ id: 'ad1' })
      prismaMock.cart.findUnique.mockResolvedValue(cart)
      prismaMock.product.updateMany.mockResolvedValue({ count: 1 })
      prismaMock.order.create.mockResolvedValue({ id: 'o1', number: 42 })
   }

   it('rejects an anonymous caller', async () => {
      const ordersPOSTResult = await ordersPOST(json({ addressId: 'ad1' }))
      expect(ordersPOSTResult.status).toBe(401)
   })

   it('rejects a JSON null body with 400', async () => {
      const response = await ordersPOST(json(null, USER))
      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
         message: 'INVALID_ORDER_REQUEST',
      })
   })

   it('returns the existing order for a repeated idempotency key without reserving stock again', async () => {
      const existingOrder = {
         id: 'o-existing',
         number: 41,
         status: 'PendingPayment',
      }
      prismaMock.order.findFirst.mockResolvedValue(existingOrder)

      const response = await ordersPOST(
         json(
            {
               addressId: 'ad1',
               idempotencyKey: 'checkout-request-1234567890',
            },
            USER
         )
      )

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual(existingOrder)
      expect(prismaMock.order.findFirst).toHaveBeenCalledWith({
         where: {
            userId: 'user-1',
            idempotencyKey: 'checkout-request-1234567890',
         },
      })
      expect(prismaMock.$transaction).not.toHaveBeenCalled()
      expect(prismaMock.product.updateMany).not.toHaveBeenCalled()
      expect(prismaMock.discountCode.updateMany).not.toHaveBeenCalled()
   })

   it('returns the committed order when concurrent requests race on the unique key', async () => {
      const existingOrder = {
         id: 'o-race-winner',
         number: 43,
         status: 'PendingPayment',
      }
      stubSuccess()
      prismaMock.order.findFirst
         .mockResolvedValueOnce(null)
         .mockResolvedValueOnce(existingOrder)
      prismaMock.order.create.mockRejectedValue(
         Object.assign(new Error('unique constraint'), { code: 'P2002' })
      )

      const response = await ordersPOST(
         json(
            {
               addressId: 'ad1',
               idempotencyKey: 'checkout-race-1234567890',
            },
            USER
         )
      )

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual(existingOrder)
      expect(prismaMock.order.findFirst).toHaveBeenNthCalledWith(1, {
         where: {
            userId: 'user-1',
            idempotencyKey: 'checkout-race-1234567890',
         },
      })
      expect(prismaMock.order.findFirst).toHaveBeenNthCalledWith(2, {
         where: {
            userId: 'user-1',
            idempotencyKey: 'checkout-race-1234567890',
         },
      })
   })

   it('rejects a malformed idempotency key', async () => {
      const response = await ordersPOST(
         json(
            {
               addressId: 'ad1',
               idempotencyKey: 'short',
            },
            USER
         )
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
         message: 'INVALID_ORDER_REQUEST',
      })
      expect(prismaMock.order.findFirst).not.toHaveBeenCalled()
   })

   it('answers 500 when a P2002 error is not caused by an existing idempotent order', async () => {
      stubSuccess()
      prismaMock.order.findFirst.mockResolvedValue(null)
      prismaMock.order.create.mockRejectedValue(
         Object.assign(new Error('unique constraint on number'), {
            code: 'P2002',
         })
      )

      const response = await ordersPOST(
         json(
            {
               addressId: 'ad1',
               idempotencyKey: 'checkout-race-1234567890',
            },
            USER
         )
      )

      expect(response.status).toBe(500)
   })

   it('requires a shipping address', async () => {
      const response = await ordersPOST(json({}, USER))

      expect(response.status).toBe(400)
      await expect(response.text()).resolves.toBe(
         'A valid shipping address is required'
      )
   })

   it('refuses an address that belongs to another customer', async () => {
      prismaMock.address.findFirst.mockResolvedValue(null)

      const response = await ordersPOST(
         json({ addressId: 'someone-elses' }, USER)
      )

      expect(response.status).toBe(404)
      await expect(response.text()).resolves.toBe('Shipping address not found')
      /* Ownership is part of the query, not a post-hoc check. */
      expect(prismaMock.address.findFirst).toHaveBeenCalledWith({
         where: { id: 'someone-elses', userId: 'user-1' },
         select: { id: true, city: true },
      })
      expect(prismaMock.order.create).not.toHaveBeenCalled()
   })

   it('creates a pending-payment order with server-computed totals', async () => {
      stubSuccess()

      const response = await ordersPOST(json({ addressId: 'ad1' }, USER))

      expect(response.status).toBe(201)
      await expect(response.json()).resolves.toEqual({ id: 'o1', number: 42 })

      /* Integer Toman: total 250, discount 10, tax 9% of 240 = 21.6 → 22
         (rounded once), payable = 240 + 22 + 0. The stored line items always
         add up to the stored total. */
      expect(prismaMock.order.create).toHaveBeenCalledWith({
         data: expect.objectContaining({
            status: 'PendingPayment',
            total: 250,
            discount: 10,
            tax: 22,
            taxRateSnapshot: 0.09,
            payable: 262,
            shipping: 0,
         }),
      })
      expect(prismaMock.notification.createMany).not.toHaveBeenCalled()
      expect(prismaMock.cartItem.deleteMany).not.toHaveBeenCalled()
   })

   it('rejects a malformed JSON body', async () => {
      const request = new Request('http://localhost/api/orders', {
         method: 'POST',
         headers: { ...USER, 'content-type': 'application/json' },
         body: '{',
      })
      const ordersPOSTResult2 = await ordersPOST(request)
      expect(ordersPOSTResult2.status).toBe(400)
   })

   it('requires a shipping method when active methods are configured', async () => {
      stubSuccess()
      prismaMock.shippingMethod.count.mockResolvedValue(1)
      /* A method that could serve this address, so the customer only forgot
         to choose one. */
      prismaMock.shippingMethod.findMany.mockResolvedValue([
         {
            type: 'FlatRate',
            amount: 30_000,
            freeAbove: null,
            allowedCities: [],
         },
      ])

      const response = await ordersPOST(json({ addressId: 'ad1' }, USER))

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
         message: 'SHIPPING_METHOD_REQUIRED',
      })
      expect(prismaMock.order.create).not.toHaveBeenCalled()
   })

   it('rejects a shipping selection that no longer exists', async () => {
      stubSuccess()
      prismaMock.shippingMethod.findFirst.mockResolvedValue(null)

      const response = await ordersPOST(
         json({ addressId: 'ad1', shippingMethodId: 'gone' }, USER)
      )

      expect(response.status).toBe(409)
      await expect(response.json()).resolves.toEqual({
         message: 'SHIPPING_METHOD_UNAVAILABLE',
      })
      expect(prismaMock.order.create).not.toHaveBeenCalled()
   })

   it('rejects a selection that does not serve the delivery city', async () => {
      stubSuccess()
      prismaMock.shippingMethod.findFirst.mockResolvedValue({
         id: 'sm1',
         title: 'فقط تهران',
         type: 'FlatRate',
         amount: 30_000,
         freeAbove: null,
         allowedCities: ['تهران'],
         carrierId: null,
         carrier: null,
      })

      const response = await ordersPOST(
         json({ addressId: 'ad1', shippingMethodId: 'sm1' }, USER)
      )

      expect(response.status).toBe(409)
      await expect(response.json()).resolves.toEqual({
         message: 'SHIPPING_METHOD_UNAVAILABLE',
      })
   })

   it('reports an undeliverable city separately from a missing selection', async () => {
      stubSuccess()
      prismaMock.shippingMethod.count.mockResolvedValue(1)
      prismaMock.shippingMethod.findMany.mockResolvedValue([
         {
            type: 'FlatRate',
            amount: 30_000,
            freeAbove: null,
            allowedCities: ['تهران'],
         },
      ])

      const response = await ordersPOST(json({ addressId: 'ad1' }, USER))

      expect(response.status).toBe(409)
      await expect(response.json()).resolves.toEqual({
         message: 'SHIPPING_NOT_AVAILABLE_FOR_CITY',
      })
      expect(prismaMock.order.create).not.toHaveBeenCalled()
   })

   it('ignores carrier-calculated methods when deciding whether a selection is needed', async () => {
      /* A store whose only active row is unpriceable must still be able to
         take orders, otherwise every checkout is blocked. */
      stubSuccess()
      prismaMock.shippingMethod.count.mockResolvedValue(0)

      const response = await ordersPOST(json({ addressId: 'ad1' }, USER))

      expect(response.status).toBe(201)
      expect(prismaMock.order.create).toHaveBeenCalled()
   })

   it('uses the selected shipping quote and database tax settings', async () => {
      stubSuccess()
      prismaMock.address.findFirst.mockResolvedValue({
         id: 'ad1',
         city: 'تهران',
      })
      prismaMock.shippingMethod.count.mockResolvedValue(1)
      prismaMock.shippingMethod.findFirst.mockResolvedValue({
         id: 'sm1',
         title: 'پست پیشتاز',
         type: 'FlatRate',
         amount: 25,
         freeAbove: null,
         allowedCities: ['تهران'],
         carrierId: null,
         carrier: null,
      })
      prismaMock.storeSetting.findUnique.mockResolvedValue({
         taxEnabled: true,
         taxRate: 0.1,
      })

      const response = await ordersPOST(
         json(
            {
               addressId: 'ad1',
               shippingMethodId: 'sm1',
            },
            USER
         )
      )

      expect(response.status).toBe(201)
      expect(prismaMock.order.create).toHaveBeenCalledWith({
         data: expect.objectContaining({
            shippingMethodId: 'sm1',
            shippingMethodName: 'پست پیشتاز',
            shipping: 25,
            taxRateSnapshot: 0.1,
            tax: 24,
            payable: 289,
         }),
      })
   })

   it('prices a carrier method from its adapter at checkout', async () => {
      /* The one path that needs the carrier adapter: a `Carrier` method has no
         hand-entered amount, and its price comes from `quoteShippingWithCarrier`
         with the fake carrier in `Fake` mode — 45,000 Toman plus 12,000 per
         kilogram. The cart here is 2 units of a 500 g product, so 1 kg, and the
         quote is 57,000. */
      stubSuccess()
      prismaMock.address.findFirst.mockResolvedValue({ id: 'ad1', city: 'تهران' })
      prismaMock.shippingMethod.count.mockResolvedValue(1)
      prismaMock.shippingMethod.findFirst.mockResolvedValue({
         id: 'sm1',
         title: 'پست پیشتاز',
         type: 'CarrierCalculated',
         amount: 0,
         freeAbove: null,
         allowedCities: ['تهران'],
         carrierId: 'c1',
         carrier: {
            id: 'c1',
            code: 'Post',
            title: 'پست',
            isActive: true,
            mode: 'Fake',
            settings: {},
         },
      })

      const response = await ordersPOST(
         json({ addressId: 'ad1', shippingMethodId: 'sm1' }, USER)
      )

      expect(response.status).toBe(201)
      expect(prismaMock.order.create).toHaveBeenCalledWith({
         data: expect.objectContaining({
            shippingMethodId: 'sm1',
            shipping: 57_000,
         }),
      })
   })

   it('refuses a carrier method whose carrier is not usable', async () => {
      /* A live carrier with no rate integration cannot quote, and the order must
         not be created at the hand-entered amount of zero — that would ship for
         free. */
      stubSuccess()
      prismaMock.address.findFirst.mockResolvedValue({ id: 'ad1', city: 'تهران' })
      prismaMock.shippingMethod.count.mockResolvedValue(1)
      prismaMock.shippingMethod.findFirst.mockResolvedValue({
         id: 'sm1',
         title: 'پست پیشتاز',
         type: 'CarrierCalculated',
         amount: 0,
         freeAbove: null,
         allowedCities: ['تهران'],
         carrierId: 'c1',
         carrier: {
            id: 'c1',
            code: 'Post',
            title: 'پست',
            isActive: true,
            mode: 'Live',
            settings: {},
         },
      })

      const response = await ordersPOST(
         json({ addressId: 'ad1', shippingMethodId: 'sm1' }, USER)
      )

      expect(response.status).toBe(409)
      await expect(response.json()).resolves.toEqual({
         message: 'SHIPPING_METHOD_UNAVAILABLE',
      })
      expect(prismaMock.order.create).not.toHaveBeenCalled()
   })

   it('rejects a shipping method not serving the selected city', async () => {
      stubSuccess()
      prismaMock.address.findFirst.mockResolvedValue({ id: 'ad1', city: 'کرج' })
      prismaMock.shippingMethod.count.mockResolvedValue(1)
      prismaMock.shippingMethod.findFirst.mockResolvedValue({
         id: 'sm1',
         title: 'ارسال تهران',
         type: 'FlatRate',
         amount: 25,
         freeAbove: null,
         allowedCities: ['تهران'],
         carrierId: null,
         carrier: null,
      })

      const response = await ordersPOST(
         json(
            {
               addressId: 'ad1',
               shippingMethodId: 'sm1',
            },
            USER
         )
      )

      expect(response.status).toBe(409)
      await expect(response.json()).resolves.toEqual({
         message: 'SHIPPING_METHOD_UNAVAILABLE',
      })
      expect(prismaMock.order.create).not.toHaveBeenCalled()
   })

   it('reserves stock for every line inside the transaction', async () => {
      stubSuccess()

      await ordersPOST(json({ addressId: 'ad1' }, USER))

      expect(prismaMock.$transaction).toHaveBeenCalled()
      expect(prismaMock.product.updateMany).toHaveBeenCalledWith({
         where: { id: 'p1', isAvailable: true, stock: { gte: 2 } },
         data: { stock: { decrement: 2 } },
      })
      expect(prismaMock.product.updateMany).toHaveBeenCalledWith({
         where: { id: 'p2', isAvailable: true, stock: { gte: 1 } },
         data: { stock: { decrement: 1 } },
      })
   })

   it('answers 409 when stock changes between the read and the reservation', async () => {
      stubSuccess()
      prismaMock.product.updateMany.mockResolvedValue({ count: 0 })

      const response = await ordersPOST(json({ addressId: 'ad1' }, USER))

      expect(response.status).toBe(409)
      await expect(response.text()).resolves.toBe(
         'One or more products no longer have enough stock'
      )
      expect(prismaMock.order.create).not.toHaveBeenCalled()
   })

   it('answers 409 before writing when a line cannot be fulfilled', async () => {
      prismaMock.address.findFirst.mockResolvedValue({ id: 'ad1' })
      prismaMock.cart.findUnique.mockResolvedValue({
         items: [
            {
               count: 99,
               productId: 'p1',
               variantId: null,
               variant: null,
               product: {
                  price: 100,
                  discount: 0,
                  stock: 2,
                  isAvailable: true,
                  status: 'PUBLISHED',
                  _count: { variants: 0 },
               },
            },
         ],
      })

      const response = await ordersPOST(json({ addressId: 'ad1' }, USER))

      expect(response.status).toBe(409)
      expect(prismaMock.$transaction).not.toHaveBeenCalled()
      expect(prismaMock.order.create).not.toHaveBeenCalled()
   })

   it('answers 409 for an unavailable product', async () => {
      prismaMock.address.findFirst.mockResolvedValue({ id: 'ad1' })
      prismaMock.cart.findUnique.mockResolvedValue({
         items: [
            {
               count: 1,
               productId: 'p1',
               variantId: null,
               variant: null,
               product: {
                  price: 100,
                  discount: 0,
                  stock: 5,
                  isAvailable: false,
                  status: 'PUBLISHED',
                  _count: { variants: 0 },
               },
            },
         ],
      })

      const ordersPOSTResult3 = await ordersPOST(
         json({ addressId: 'ad1' }, USER)
      )
      expect(ordersPOSTResult3.status).toBe(409)
   })

   it('checks a discount code when one is supplied', async () => {
      stubSuccess()
      prismaMock.discountCode.findFirst.mockResolvedValue({
         id: 'd1',
         percent: 10,
         maxDiscountAmount: 20,
         minOrderAmount: 0,
         maxUsesPerUser: 1,
      })
      prismaMock.discountCode.updateMany.mockResolvedValue({ count: 1 })

      await ordersPOST(json({ addressId: 'ad1', discountCode: 'SAVE10' }, USER))

      /* The lookup now pins the validity window as well as the remaining stock. */
      expect(prismaMock.discountCode.findFirst).toHaveBeenCalledWith({
         where: {
            code: 'SAVE10',
            stock: { gte: 1 },
            startDate: { lte: expect.any(Date) },
            endDate: { gte: expect.any(Date) },
         },
         select: {
            id: true,
            percent: true,
            maxDiscountAmount: true,
            minOrderAmount: true,
            maxUsesPerUser: true,
         },
      })
      /* One redemption per customer by default, counted against orders that
         were not cancelled. */
      expect(prismaMock.order.count).toHaveBeenCalledWith({
         where: {
            userId: USER['X-USER-ID'],
            discountCodeId: 'd1',
            status: {
               in: expect.arrayContaining(['PendingPayment', 'Delivered']),
            },
         },
      })
      expect(prismaMock.discountCode.updateMany).toHaveBeenCalledWith({
         where: {
            id: 'd1',
            stock: { gte: 1 },
            startDate: { lte: expect.any(Date) },
            endDate: { gte: expect.any(Date) },
         },
         data: { stock: { decrement: 1 } },
      })
      expect(prismaMock.order.create).toHaveBeenCalledWith({
         data: expect.objectContaining({
            discountCodeId: 'd1',
            /* 250 − 30 (product + coupon) = 220; 9% of 220 = 19.8 → 20. */
            discount: 30,
            tax: 20,
            payable: 240,
         }),
      })
   })

   it('enforces the coupon floor and the per-customer limit', async () => {
      stubSuccess()
      const coupon = {
         id: 'd1',
         percent: 10,
         maxDiscountAmount: 20,
         minOrderAmount: 10_000,
         maxUsesPerUser: 2,
      }
      prismaMock.discountCode.findFirst.mockResolvedValue(coupon)

      const tooSmall = await ordersPOST(
         json({ addressId: 'ad1', discountCode: 'SAVE10' }, USER)
      )
      expect(tooSmall.status).toBe(400)
      await expect(tooSmall.json()).resolves.toEqual({
         message: 'DISCOUNT_MIN_ORDER_NOT_MET',
      })
      /* The floor is checked before the coupon is decremented. */
      expect(prismaMock.discountCode.updateMany).not.toHaveBeenCalled()

      prismaMock.discountCode.findFirst.mockResolvedValue({
         ...coupon,
         minOrderAmount: 100,
      })
      prismaMock.order.count.mockResolvedValue(2)

      const exhausted = await ordersPOST(
         json({ addressId: 'ad1', discountCode: 'SAVE10' }, USER)
      )
      expect(exhausted.status).toBe(409)
      await expect(exhausted.json()).resolves.toEqual({
         message: 'DISCOUNT_CODE_ALREADY_USED',
      })
      expect(prismaMock.discountCode.updateMany).not.toHaveBeenCalled()
   })

   it('skips the per-customer limit when it is disabled with 0', async () => {
      stubSuccess()
      prismaMock.discountCode.findFirst.mockResolvedValue({
         id: 'd1',
         percent: 10,
         maxDiscountAmount: 20,
         minOrderAmount: 0,
         maxUsesPerUser: 0,
      })
      prismaMock.discountCode.updateMany.mockResolvedValue({ count: 1 })

      const response = await ordersPOST(
         json({ addressId: 'ad1', discountCode: 'SAVE10' }, USER)
      )

      expect(response.status).toBe(201)
      expect(prismaMock.order.count).not.toHaveBeenCalled()
   })

   it('rejects an expired or unknown discount code', async () => {
      stubSuccess()
      prismaMock.discountCode.findFirst.mockResolvedValue(null)

      const response = await ordersPOST(
         json({ addressId: 'ad1', discountCode: 'OLD' }, USER)
      )

      expect(response.status).toBe(400)
      await expect(response.text()).resolves.toBe(
         'Discount code is invalid or expired'
      )
      expect(prismaMock.order.create).not.toHaveBeenCalled()
   })

   it('refuses the order when the coupon runs out mid-checkout', async () => {
      /* Two shoppers racing for the last use of a code: the conditional
         decrement matches no row, so the whole transaction must roll back
         rather than let the second shopper keep an unearned discount. */
      stubSuccess()
      prismaMock.discountCode.findFirst.mockResolvedValue({
         id: 'd1',
         percent: 10,
         maxDiscountAmount: 20,
      })
      prismaMock.discountCode.updateMany.mockResolvedValue({ count: 0 })

      const response = await ordersPOST(
         json({ addressId: 'ad1', discountCode: 'SAVE10' }, USER)
      )

      expect(response.status).toBe(400)
      await expect(response.text()).resolves.toBe(
         'Discount code is invalid or expired'
      )
      expect(prismaMock.order.create).not.toHaveBeenCalled()
      /* Stock reserved for the abandoned attempt must not leak. */
      expect(prismaMock.product.updateMany).not.toHaveBeenCalled()
   })

   it('awards a zero discount rather than failing when the coupon grants nothing', async () => {
      /* A coupon with a zero cap still has to produce a coherent order. */
      stubSuccess()
      prismaMock.discountCode.findFirst.mockResolvedValue({
         id: 'd1',
         percent: 50,
         maxDiscountAmount: 0,
      })
      prismaMock.discountCode.updateMany.mockResolvedValue({ count: 1 })

      const response = await ordersPOST(
         json({ addressId: 'ad1', discountCode: 'ZERO' }, USER)
      )

      expect(response.status).toBe(201)
      expect(prismaMock.order.create).toHaveBeenCalledWith({
         data: expect.objectContaining({
            discountCodeId: 'd1',
            discount: 10,
            tax: 22,
            payable: 262,
         }),
      })
   })

   it('keeps the cart intact until the payment callback is verified', async () => {
      stubSuccess()

      const response = await ordersPOST(json({ addressId: 'ad1' }, USER))

      expect(response.status).toBe(201)
      expect(prismaMock.cartItem.deleteMany).not.toHaveBeenCalled()
   })

   it('answers 400 when the cart is empty or missing', async () => {
      prismaMock.address.findFirst.mockResolvedValue({ id: 'ad1' })
      prismaMock.cart.findUnique.mockResolvedValue(null)

      const response = await ordersPOST(json({ addressId: 'ad1' }, USER))

      expect(response.status).toBe(400)
      await expect(response.text()).resolves.toBe('Your cart is empty')
   })

   it('answers 400 for a cart with no items', async () => {
      prismaMock.address.findFirst.mockResolvedValue({ id: 'ad1' })
      prismaMock.cart.findUnique.mockResolvedValue({ items: [] })

      const ordersPOSTResult4 = await ordersPOST(
         json({ addressId: 'ad1' }, USER)
      )
      expect(ordersPOSTResult4.status).toBe(400)
   })

   it('answers 500 on an unexpected database failure', async () => {
      prismaMock.address.findFirst.mockResolvedValue({ id: 'ad1' })
      prismaMock.cart.findUnique.mockRejectedValue(new Error('down'))

      const response = await ordersPOST(json({ addressId: 'ad1' }, USER))

      expect(response.status).toBe(500)
      await expect(response.text()).resolves.toBe('Internal error')
   })

   it('answers 500 when a non-Error value is thrown mid-checkout', async () => {
      stubSuccess()
      prismaMock.$transaction.mockRejectedValue('plain string failure')

      const response = await ordersPOST(json({ addressId: 'ad1' }, USER))

      expect(response.status).toBe(500)
      await expect(response.text()).resolves.toBe('Internal error')
   })
})

describe('GET /api/orders/[orderId]', () => {
   it('rejects an anonymous caller', async () => {
      const orderGETResult = await orderGET(get(), call({ orderId: 'o1' }))
      expect(orderGETResult.status).toBe(401)
   })

   it('rejects an empty id', async () => {
      const response = await orderGET(get(USER), call({ orderId: '' }))

      expect(response.status).toBe(400)
      expect(await response.text()).toBe('orderId is required')
   })

   it('returns only safe tracking fields for the caller order', async () => {
      prismaMock.order.findFirst.mockResolvedValue({
         id: 'o1',
         status: 'Shipped',
         shippingTrackingNumber: 'TRK-1',
         shippingCarrierName: 'پست',
         shippingMethodName: 'پست پیشتاز',
      })

      const response = await orderGET(get(USER), call({ orderId: 'o1' }))

      await expect(response.json()).resolves.toEqual({
         id: 'o1',
         status: 'Shipped',
         shippingTrackingNumber: 'TRK-1',
         shippingCarrierName: 'پست',
         shippingMethodName: 'پست پیشتاز',
      })
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      expect(prismaMock.order.findFirst).toHaveBeenCalledWith({
         where: { userId: 'user-1', id: 'o1' },
         select: expect.objectContaining({
            id: true,
            status: true,
            shippingTrackingNumber: true,
            shippingCarrierName: true,
            shippingMethodName: true,
         }),
      })
   })

   it('answers 404 when the order does not belong to the caller', async () => {
      prismaMock.order.findFirst.mockResolvedValue(null)

      const response = await orderGET(get(USER), call({ orderId: 'o9' }))

      expect(response.status).toBe(404)
      expect(await response.text()).toBe('Order not found')
   })

   it('answers 500 when loading the order fails', async () => {
      prismaMock.order.findFirst.mockRejectedValue(new Error('db down'))

      const response = await orderGET(get(USER), call({ orderId: 'o9' }))

      expect(response.status).toBe(500)
      expect(await response.text()).toBe('Internal error')
   })
})

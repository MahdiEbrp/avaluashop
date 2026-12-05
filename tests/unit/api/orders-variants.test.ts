import { POST as ordersPOST } from '@/app/api/orders/route'

import { USER, json, prismaMock, silenceConsole } from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/cache', () => import('../support/cache'))

/* The checkout rate limiter is in-memory; this file flips its verdict per
   test, so the module is mocked with a controllable `consume`. */
const { consumeMock } = vi.hoisted(() => ({ consumeMock: vi.fn() }))
vi.mock('@/lib/rate-limit', () => ({
   CHECKOUT_POLICY: { max: 5, windowMs: 60_000 },
   clientIp: () => '127.0.0.1',
   limitKey: (...parts: unknown[]) => parts.join(':'),
   consume: (...args: unknown[]) => consumeMock(...args),
   tooManyRequests: (retryAfterSeconds: number) =>
      new Response('Too Many Requests', {
         status: 429,
         headers: { 'Retry-After': String(retryAfterSeconds) },
      }),
}))

const sellableVariant = (
   over: Record<string, unknown> = {}
): Record<string, unknown> => ({
   id: 'v1',
   productId: 'p1',
   isAvailable: true,
   price: 900,
   discount: 100,
   stock: 5,
   optionValues: [
      { optionValue: { value: 'مشکی' } },
      { optionValue: { value: '256GB' } },
   ],
   ...over,
})

const variantCart = (
   variant: Record<string, unknown> | null
) => ({
   items: [
      {
         count: 2,
         productId: 'p1',
         variantId: variant === null ? null : 'v1',
         variant,
         product: {
            price: 1000,
            discount: 50,
            stock: 0,
            isAvailable: true,
            status: 'PUBLISHED',
            _count: { variants: 1 },
         },
      },
   ],
})

const stubHappyPath = (cart: unknown) => {
   prismaMock.address.findFirst.mockResolvedValue({ id: 'ad1', city: 'تهران' })
   prismaMock.cart.findUnique.mockResolvedValue(cart)
   prismaMock.productVariant.updateMany.mockResolvedValue({ count: 1 })
   prismaMock.product.updateMany.mockResolvedValue({ count: 1 })
   prismaMock.shippingMethod.count.mockResolvedValue(0)
   prismaMock.storeSetting.findUnique.mockResolvedValue({
      taxEnabled: false,
      taxRate: 0,
   })
   prismaMock.order.create.mockResolvedValue({ id: 'o1', number: 42 })
}

beforeEach(() => {
   silenceConsole()
   consumeMock.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
   prismaMock.user.findUnique.mockResolvedValue(null)
})

describe('POST /api/orders — variant lines', () => {
   it('sells a variant line at the variant price and snapshots its title', async () => {
      stubHappyPath(variantCart(sellableVariant()))

      const response = await ordersPOST(json({ addressId: 'ad1' }, USER))

      expect(response.status).toBe(201)
      /* Variant stock is the single source of truth: the conditional
         decrement ran instead of the product-level one. */
      expect(prismaMock.productVariant.updateMany).toHaveBeenCalledWith(
         expect.objectContaining({
            where: expect.objectContaining({
               id: 'v1',
               productId: 'p1',
               isAvailable: true,
               stock: { gte: 2 },
            }),
            data: { stock: { decrement: 2 } },
         })
      )
      expect(prismaMock.product.updateMany).not.toHaveBeenCalled()

      const created = prismaMock.order.create.mock.calls[0][0] as {
         data: {
            orderItems: {
               create: {
                  count: number
                  price: number
                  discount: number
                  variantId?: string | null
                  variantTitle?: string | null
               }[]
            }
         }
      }
      expect(created.data.orderItems.create[0]).toMatchObject({
         count: 2,
         price: 900,
         discount: 100,
         variantId: 'v1',
         variantTitle: 'مشکی / 256GB',
      })
   })

   it('inherits product pricing when the variant has no overrides', async () => {
      stubHappyPath(
         variantCart(
            sellableVariant({ price: null, discount: null, stock: 4 })
         )
      )

      const response = await ordersPOST(json({ addressId: 'ad1' }, USER))

      expect(response.status).toBe(201)
      const created = prismaMock.order.create.mock.calls[0][0] as {
         data: {
            orderItems: {
               create: { price: number; discount: number }[]
            }
         }
      }
      expect(created.data.orderItems.create[0]).toMatchObject({
         price: 1000,
         discount: 50,
      })
   })

   it('drops a variant-product line whose variant is missing or forged', async () => {
      /* No variant selected on a variant product → nothing sellable → 409. */
      stubHappyPath(variantCart(null))
      const missing = await ordersPOST(json({ addressId: 'ad1' }, USER))
      expect(missing.status).toBe(409)
      expect(prismaMock.order.create).not.toHaveBeenCalled()

      /* A forged variant belonging to another product is dropped too. */
      stubHappyPath(
         variantCart(sellableVariant({ productId: 'other-product' }))
      )
      const forged = await ordersPOST(json({ addressId: 'ad1' }, USER))
      expect(forged.status).toBe(409)
      expect(prismaMock.order.create).not.toHaveBeenCalled()
   })

   /*
    * A product archived (or pulled back to DRAFT) *after* the shopper added it
    * must not be buyable. Checkout re-reads the product inside the order
    * request, so the gate has to run on that re-read rather than trusting the
    * cart row that was written while the product was still published.
    */
   it.each([
      ['ARCHIVED', 'an archived'],
      ['DRAFT', 'a draft'],
   ])('drops a line whose product is now %s', async (status, _label) => {
      const cart = variantCart(sellableVariant())
      ;(cart.items[0].product as Record<string, unknown>).status = status
      stubHappyPath(cart)

      const response = await ordersPOST(json({ addressId: 'ad1' }, USER))

      expect(response.status).toBe(409)
      expect(prismaMock.$transaction).not.toHaveBeenCalled()
      expect(prismaMock.product.updateMany).not.toHaveBeenCalled()
      expect(prismaMock.productVariant.updateMany).not.toHaveBeenCalled()
      expect(prismaMock.order.create).not.toHaveBeenCalled()
   })

   it('drops an unavailable variant line', async () => {
      stubHappyPath(variantCart(sellableVariant({ isAvailable: false })))

      const response = await ordersPOST(json({ addressId: 'ad1' }, USER))

      expect(response.status).toBe(409)
      expect(prismaMock.productVariant.updateMany).not.toHaveBeenCalled()
   })

   it('answers 409 when a concurrent checkout drained the variant stock', async () => {
      stubHappyPath(variantCart(sellableVariant()))
      prismaMock.productVariant.updateMany.mockResolvedValue({ count: 0 })

      const response = await ordersPOST(json({ addressId: 'ad1' }, USER))

      expect(response.status).toBe(409)
      expect(prismaMock.order.create).not.toHaveBeenCalled()
   })

   it('keeps a variant line sellable when its option values are blank', async () => {
      stubHappyPath(
         variantCart(
            sellableVariant({
               optionValues: [
                  { optionValue: { value: '' } },
                  { optionValue: { value: '256GB' } },
               ],
            })
         )
      )

      const response = await ordersPOST(json({ addressId: 'ad1' }, USER))

      expect(response.status).toBe(201)
      const created = prismaMock.order.create.mock.calls[0][0] as {
         data: {
            orderItems: { create: { variantTitle: string | null }[] }
         }
      }
      expect(created.data.orderItems.create[0].variantTitle).toBe('256GB')
   })

   it('treats an all-blank option-value list as an untitled variant', async () => {
      stubHappyPath(
         variantCart(
            sellableVariant({
               optionValues: [{ optionValue: { value: '' } }],
            })
         )
      )

      const response = await ordersPOST(json({ addressId: 'ad1' }, USER))

      expect(response.status).toBe(201)
      const created = prismaMock.order.create.mock.calls[0][0] as {
         data: {
            orderItems: { create: { variantTitle: string | null }[] }
         }
      }
      expect(created.data.orderItems.create[0].variantTitle).toBeNull()
   })

   it('treats an option-values-less variant as untitled', async () => {
      stubHappyPath(variantCart(sellableVariant({ optionValues: [] })))

      const response = await ordersPOST(json({ addressId: 'ad1' }, USER))

      expect(response.status).toBe(201)
      const created = prismaMock.order.create.mock.calls[0][0] as {
         data: {
            orderItems: { create: { variantTitle: string | null }[] }
         }
      }
      expect(created.data.orderItems.create[0].variantTitle).toBeNull()
   })
})

describe('POST /api/orders — gates', () => {
   it('answers 429 when the checkout rate limit is exhausted', async () => {
      consumeMock.mockResolvedValue({ allowed: false, retryAfterSeconds: 30 })

      const response = await ordersPOST(json({ addressId: 'ad1' }, USER))

      expect(response.status).toBe(429)
      expect(response.headers.get('Retry-After')).toBe('30')
      expect(prismaMock.address.findFirst).not.toHaveBeenCalled()
   })

   it('answers 403 for a banned account', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: true })

      const response = await ordersPOST(json({ addressId: 'ad1' }, USER))

      expect(response.status).toBe(403)
      expect(prismaMock.address.findFirst).not.toHaveBeenCalled()
   })
})
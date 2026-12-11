import { GET as ordersGET } from '@/app/api/admin/orders/route'

import { ADMIN, get, prismaMock, silenceConsole } from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/cache', () => import('../support/cache'))

beforeEach(() => {
   silenceConsole()
})

describe('GET /api/admin/orders', () => {
   it('requires an admin session', async () => {
      const response = await ordersGET(get())

      expect(response.status).toBe(403)
      expect(prismaMock.order.findMany).not.toHaveBeenCalled()
   })

   it('returns a paginated, unfiltered list by default', async () => {
      prismaMock.order.count.mockResolvedValue(0)
      prismaMock.order.findMany.mockResolvedValue([])

      const response = await ordersGET(
         get(ADMIN, 'http://localhost/api/admin/orders')
      )

      expect(response.status).toBe(200)
      expect(response.headers.get('Cache-Control')).toBe('private, no-store')
      expect(await response.json()).toEqual({
         orders: [],
         total: 0,
         page: 1,
         totalPages: 1,
      })
      expect(prismaMock.order.findMany).toHaveBeenCalledWith(
         expect.objectContaining({
            where: {},
            orderBy: { createdAt: 'desc' },
            skip: 0,
            take: 12,
         })
      )
   })

   it('honours the same filter contract as the orders page', async () => {
      prismaMock.order.count.mockResolvedValue(30)
      prismaMock.order.findMany.mockResolvedValue([{ id: 'o1', number: 42 }])

      const filtered =
         'http://localhost/api/admin/orders?q=%D8%B9%D9%84%DB%8C&number=%DB%B4%DB%B2'
         + '&isPaid=true&sort=highest_payable&minPayable=10&maxPayable=900'
         + '&from=2026-11-01&to=2026-12-01&page=2'
      const response = await ordersGET(get(ADMIN, filtered))

      expect(response.status).toBe(200)
      const body = await response.json()
      expect(body.page).toBe(2)
      expect(body.totalPages).toBe(3)

      const args = prismaMock.order.findMany.mock.calls[0][0]
      expect(args.skip).toBe(12)
      expect(args.orderBy).toEqual({ payable: 'desc' })
      expect(args.where).toMatchObject({
         user: { name: { contains: 'علی', mode: 'insensitive' } },
         number: 42,
         isPaid: true,
         payable: { gte: 10, lte: 900 },
      })
      expect(args.where.createdAt.gte).toBeInstanceOf(Date)
      expect(args.where.createdAt.lte).toBeInstanceOf(Date)
   })

   it('swaps a reversed date range instead of matching nothing', async () => {
      prismaMock.order.count.mockResolvedValue(0)
      prismaMock.order.findMany.mockResolvedValue([])

      await ordersGET(
         get(
            ADMIN,
            'http://localhost/api/admin/orders?from=2026-12-10&to=2026-12-01'
         )
      )

      const { where } = prismaMock.order.findMany.mock.calls[0][0]
      expect(where.createdAt.gte.getTime()).toBeLessThan(
         where.createdAt.lte.getTime()
      )
   })

   it('ignores malformed values instead of erroring', async () => {
      prismaMock.order.count.mockResolvedValue(0)
      prismaMock.order.findMany.mockResolvedValue([])

      const response = await ordersGET(
         get(
            ADMIN,
            'http://localhost/api/admin/orders?number=12a3&from=yesterday&isPaid=maybe&page=0&sort=banana'
         )
      )

      expect(response.status).toBe(200)
      expect(prismaMock.order.findMany).toHaveBeenCalledWith(
         expect.objectContaining({
            where: {},
            orderBy: { createdAt: 'desc' },
            skip: 0,
         })
      )
   })

   it('answers 500 when the database read fails', async () => {
      prismaMock.order.count.mockRejectedValue(new Error('db down'))

      const response = await ordersGET(
         get(ADMIN, 'http://localhost/api/admin/orders')
      )

      expect(response.status).toBe(500)
      const body: { message: string } = await response.json()
      expect(body.message).toBe('ORDERS_READ_FAILED')
   })
})

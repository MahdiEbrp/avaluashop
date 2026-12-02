import { getAdminDashboardStats } from '@/actions/get-admin-dashboard-stats'

import { prismaMock } from '../support/db'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

/* Month-aware mocks: counts/rows requested with a `createdAt.lt` bound are the
 * "last month" slice, those with only `createdAt.gte` are "this month", and
 * everything else is the all-time/current value. */
const rows = (values: number[]) => values.map((payable) => ({ payable }))

const monthBounds = (args?: unknown) => {
   const where = (args as { where?: Record<string, unknown> } | undefined)?.where
   return where?.createdAt as { gte?: Date; lt?: Date } | undefined
}

const mockMonthlyCount = (
   fn: { mockImplementation: (impl: (args?: unknown) => Promise<number>) => void },
   { total, thisMonth, lastMonth }: { total: number; thisMonth: number; lastMonth: number }
) => {
   fn.mockImplementation((args?: unknown) => {
      const where = (args as { where?: Record<string, unknown> } | undefined)?.where
      const createdAt = monthBounds(args)

      if (createdAt?.lt) return Promise.resolve(lastMonth)
      if (createdAt?.gte) return Promise.resolve(thisMonth)
      if (where?.isAvailable) return Promise.resolve(3)
      return Promise.resolve(total)
   })
}

const mockMonthlyRevenue = (
   fn: {
      mockImplementation: (
         impl: (args?: unknown) => Promise<{ payable: number }[]>
      ) => void
   },
   { total, thisMonth, lastMonth }: { total: number[]; thisMonth: number[]; lastMonth: number[] }
) => {
   fn.mockImplementation((args?: unknown) => {
      const createdAt = monthBounds(args)

      if (createdAt?.lt) return Promise.resolve(rows(lastMonth))
      if (createdAt?.gte) return Promise.resolve(rows(thisMonth))
      return Promise.resolve(rows(total))
   })
}

const resetAll = () => {
   prismaMock.order.count.mockReset()
   prismaMock.order.findMany.mockReset()
   prismaMock.product.count.mockReset()
   prismaMock.category.count.mockReset()
   prismaMock.brand.count.mockReset()
   prismaMock.payment.count.mockReset()
   prismaMock.user.count.mockReset()
   prismaMock.banner.count.mockReset()
   prismaMock.discountCode.count.mockReset()
   prismaMock.shippingMethod.count.mockReset()
}

describe('getAdminDashboardStats', () => {
   beforeEach(resetAll)

   it('aggregates every live card stat with month-over-month deltas', async () => {
      mockMonthlyRevenue(prismaMock.order.findMany, {
         total: [120.5, 79.5],
         thisMonth: [150],
         lastMonth: [50],
      })
      mockMonthlyCount(prismaMock.order.count, { total: 7, thisMonth: 4, lastMonth: 2 })
      mockMonthlyCount(prismaMock.product.count, { total: 42, thisMonth: 10, lastMonth: 5 })
      mockMonthlyCount(prismaMock.category.count, { total: 8, thisMonth: 4, lastMonth: 8 })
      prismaMock.brand.count.mockResolvedValue(9)
      mockMonthlyCount(prismaMock.payment.count, { total: 11, thisMonth: 6, lastMonth: 3 })
      mockMonthlyCount(prismaMock.user.count, { total: 13, thisMonth: 7, lastMonth: 7 })
      mockMonthlyCount(prismaMock.banner.count, { total: 2, thisMonth: 1, lastMonth: 4 })
      mockMonthlyCount(prismaMock.discountCode.count, { total: 5, thisMonth: 2, lastMonth: 1 })
      mockMonthlyCount(prismaMock.shippingMethod.count, { total: 6, thisMonth: 0, lastMonth: 0 })

      await expect(getAdminDashboardStats()).resolves.toEqual({
         revenue: { value: 200, deltaPct: 200 },
         paidOrders: { value: 7, deltaPct: 100 },
         products: { value: 42, deltaPct: 100 },
         inStockProducts: 3,
         categories: { value: 8, deltaPct: -50 },
         brands: { value: 9, deltaPct: null },
         successfulPayments: { value: 11, deltaPct: 100 },
         customers: { value: 13, deltaPct: 0 },
         banners: { value: 2, deltaPct: -75 },
         activeDiscountCodes: { value: 5, deltaPct: 100 },
         activeShippingMethods: { value: 6, deltaPct: null },
      })
   })

   it('queries revenue and counts with Jalali month bounds', async () => {
      mockMonthlyRevenue(prismaMock.order.findMany, {
         total: [],
         thisMonth: [],
         lastMonth: [],
      })
      mockMonthlyCount(prismaMock.order.count, { total: 0, thisMonth: 0, lastMonth: 0 })

      await getAdminDashboardStats()

      const boundsOf = (call: unknown[]) =>
         (call[0] as { where: { createdAt: { gte: Date; lt?: Date } } }).where
            .createdAt

      const thisMonthCall = prismaMock.order.findMany.mock.calls.find(([args]) => {
         const createdAt = monthBounds(args)
         return Boolean(createdAt?.gte) && !createdAt?.lt
      })
      const lastMonthCall = prismaMock.order.findMany.mock.calls.find(([args]) => {
         const createdAt = monthBounds(args)
         return Boolean(createdAt?.gte) && Boolean(createdAt?.lt)
      })

      if (!thisMonthCall || !lastMonthCall) {
         throw new Error('expected both this-month and last-month revenue queries')
      }

      const thisBounds = boundsOf(thisMonthCall)
      const lastBounds = boundsOf(lastMonthCall)

      expect(thisBounds.gte).toBeInstanceOf(Date)
      expect(lastBounds.gte).toBeInstanceOf(Date)
      expect(lastBounds.lt).toEqual(thisBounds.gte)
      expect(lastBounds.gte.getTime()).toBeLessThan(thisBounds.gte.getTime())
   })

   it('reports zero/null deltas for an empty shop', async () => {
      mockMonthlyRevenue(prismaMock.order.findMany, {
         total: [],
         thisMonth: [],
         lastMonth: [],
      })
      prismaMock.product.count.mockResolvedValue(0)

      await expect(getAdminDashboardStats()).resolves.toEqual({
         revenue: { value: 0, deltaPct: null },
         paidOrders: { value: 0, deltaPct: null },
         products: { value: 0, deltaPct: null },
         inStockProducts: 0,
         categories: { value: 0, deltaPct: null },
         brands: { value: 0, deltaPct: null },
         successfulPayments: { value: 0, deltaPct: null },
         customers: { value: 0, deltaPct: null },
         banners: { value: 0, deltaPct: null },
         activeDiscountCodes: { value: 0, deltaPct: null },
         activeShippingMethods: { value: 0, deltaPct: null },
      })
   })

   it('treats a fresh month over a zero baseline as 100% growth', async () => {
      mockMonthlyRevenue(prismaMock.order.findMany, {
         total: [90],
         thisMonth: [90],
         lastMonth: [],
      })
      mockMonthlyCount(prismaMock.order.count, { total: 3, thisMonth: 3, lastMonth: 0 })

      const stats = await getAdminDashboardStats()

      expect(stats.revenue).toEqual({ value: 90, deltaPct: 100 })
      expect(stats.paidOrders).toEqual({ value: 3, deltaPct: 100 })
   })

   it('counts the currently-active discount codes with stock and date window', async () => {
      mockMonthlyRevenue(prismaMock.order.findMany, {
         total: [],
         thisMonth: [],
         lastMonth: [],
      })

      await getAdminDashboardStats()

      const activeCall = prismaMock.discountCode.count.mock.calls.find(([args]) => {
         const where = (args as { where?: { stock?: { gt: number } } } | undefined)
            ?.where
         return where?.stock?.gt === 0
      })
      if (!activeCall) {
         throw new Error('expected the active-discount-codes query')
      }
      const where = (activeCall[0] as {
         where: {
            stock: { gt: number }
            startDate: { lte: Date }
            endDate: { gte: Date }
         }
      }).where
      expect(where.startDate.lte).toBeInstanceOf(Date)
      expect(where.endDate.gte).toBeInstanceOf(Date)
   })
})

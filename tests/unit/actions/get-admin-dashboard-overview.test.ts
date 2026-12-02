import {
   getDashboardKpis,
   getNeedsAttention,
   getRecentActivity,
   getRecentOrders,
   getRevenueOverview,
   getSetupStatus,
   getStoreCounters,
   getTopProducts,
} from '@/actions/get-admin-dashboard-overview'
import { resolveDashboardRange } from '@/lib/dashboard-range'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

import { prismaMock } from '../support/db'

const NOW = new Date(2026, 11, 2, 15, 30, 0)
const range7d = resolveDashboardRange({ range: '7d' }, NOW)
const rangeToday = resolveDashboardRange({ range: 'today' }, NOW)

describe('getRevenueOverview', () => {
   it('buckets current and previous windows and totals them', async () => {
      const currentPaid = [
         {
            createdAt: new Date(range7d.from.getTime() + 3_600_000),
            payable: 100_000,
         },
         { createdAt: new Date(range7d.from.getTime() + 3_600_000), payable: 50_000 },
         { createdAt: range7d.to, payable: 999_000 }, // excluded by query (lt) — mock returns it, index clamps
      ]
      const previousPaid = [
         {
            createdAt: new Date(range7d.previousFrom.getTime() + 3_600_000),
            payable: 40_000,
         },
      ]
      prismaMock.order.findMany.mockImplementation((args?: {
         where?: { createdAt?: { gte?: Date } }
      }) => {
         const gte = args?.where?.createdAt?.gte?.getTime?.() ?? 0
         return Promise.resolve(
            gte >= range7d.from.getTime() ? currentPaid : previousPaid
         )
      })

      const overview = await getRevenueOverview(range7d)

      expect(overview.points).toHaveLength(7)
      expect(overview.points[0].current).toBe(150_000)
      expect(overview.points[0].previous).toBe(40_000)
      expect(overview.currentOrders).toBe(3)
      expect(overview.previousOrders).toBe(1)
   })

   it('buckets hourly for today including clock-skewed future orders', async () => {
      prismaMock.order.findMany.mockImplementation((args?: {
         where?: { createdAt?: { gte?: Date } }
      }) => {
         const gte = args?.where?.createdAt?.gte?.getTime?.() ?? 0
         return Promise.resolve(
            gte >= rangeToday.from.getTime()
               ? [{ createdAt: new Date(rangeToday.from.getTime() + 2 * 3_600_000), payable: 10_000 }]
               : []
         )
      })

      const overview = await getRevenueOverview(rangeToday)

      expect(overview.points).toHaveLength(24)
      expect(overview.points[2].current).toBe(10_000)
      expect(overview.previousTotal).toBe(0)
   })
})

describe('getDashboardKpis', () => {
   it('computes toman revenue and deltas against the previous window', async () => {
      prismaMock.order.aggregate.mockImplementation((args?: {
         where?: { createdAt?: { gte?: Date } }
      }) => {
         const gte = args?.where?.createdAt?.gte?.getTime?.() ?? 0
         return Promise.resolve({
            _sum: { payable: gte >= range7d.from.getTime() ? 200_000 : 100_000 },
         })
      })
      prismaMock.order.count.mockImplementation((args?: {
         where?: { createdAt?: { gte?: Date } }
      }) => {
         const gte = args?.where?.createdAt?.gte?.getTime?.() ?? 0
         return Promise.resolve(gte >= range7d.from.getTime() ? 4 : 2)
      })
      prismaMock.payment.count.mockResolvedValue(3)
      prismaMock.user.count.mockImplementation((args?: {
         where?: { createdAt?: { gte?: Date } }
      }) => {
         const gte = args?.where?.createdAt?.gte?.getTime?.() ?? 0
         return Promise.resolve(gte >= range7d.from.getTime() ? 10 : 0)
      })

      const kpis = await getDashboardKpis(range7d)

      expect(kpis.revenue).toEqual({ value: 200_000, deltaPct: 100 })
      expect(kpis.paidOrders).toEqual({ value: 4, deltaPct: 100 })
      expect(kpis.successfulPayments.deltaPct).toBe(0)
      // zero previous baseline ⇒ no fake +100%
      expect(kpis.newCustomers).toEqual({ value: 10, deltaPct: null })
   })

   it('treats a null aggregate sum as zero', async () => {
      prismaMock.order.aggregate.mockResolvedValue({ _sum: { payable: null } })

      const kpis = await getDashboardKpis(range7d)

      expect(kpis.revenue).toEqual({ value: 0, deltaPct: null })
   })
})

describe('getNeedsAttention', () => {
   it('splits fresh vs delayed processing and counts the other chips', async () => {
      prismaMock.order.count.mockImplementation((args?: {
         where?: { createdAt?: { gte?: Date; lt?: Date } }
      }) => {
         const where = args?.where
         if (where?.createdAt?.gte) return Promise.resolve(2)
         if (where?.createdAt?.lt) return Promise.resolve(5)
         return Promise.resolve(0)
      })
      prismaMock.payment.count.mockResolvedValue(7)
      prismaMock.product.count.mockResolvedValue(3)

      const attention = await getNeedsAttention(NOW)

      expect(attention).toEqual({
         pendingProcessing: 2,
         delayedShipments: 5,
         failedPayments: 7,
         lowStockProducts: 3,
      })
   })
})

describe('getRecentOrders', () => {
   const paidAt = new Date(NOW.getTime() - 3_600_000)

   it('prefers the user name, then falls back to email and phone', async () => {
      prismaMock.order.findMany.mockResolvedValue([
         {
            id: 'o1',
            number: 1,
            payable: 10_000,
            status: 'Shipped',
            isPaid: true,
            createdAt: paidAt,
            user: { name: 'سارا', email: 's@x.c', phone: '09120000000' },
         },
         {
            id: 'o2',
            number: 2,
            payable: 20_000,
            status: 'Delivered',
            isPaid: true,
            createdAt: paidAt,
            user: { name: null, email: 'mail@x.c', phone: '0912' },
         },
         {
            id: 'o3',
            number: 3,
            payable: 30_000,
            status: 'Cancelled',
            isPaid: false,
            createdAt: paidAt,
            user: { name: null, email: null, phone: '0935' },
         },
         {
            id: 'o4',
            number: 4,
            payable: 40_000,
            status: 'Denied',
            isPaid: false,
            createdAt: paidAt,
            user: { name: null, email: null, phone: null },
         },
      ])

      const orders = await getRecentOrders()

      expect(orders.map((order) => order.customerName)).toEqual([
         'سارا',
         'mail@x.c',
         '0935',
         null,
      ])
   })

   it('queries with a take limit', async () => {
      prismaMock.order.findMany.mockResolvedValue([])

      await getRecentOrders(3)

      expect(prismaMock.order.findMany).toHaveBeenCalledWith(
         expect.objectContaining({ take: 3 })
      )
   })
})

describe('getTopProducts', () => {
   it('returns an empty list when no sales exist in the window', async () => {
      prismaMock.orderItem.groupBy.mockResolvedValue([])

      await expect(getTopProducts(range7d)).resolves.toEqual([])
      expect(prismaMock.product.findMany).not.toHaveBeenCalled()
   })

   it('joins product details and tolerates missing products and null sums', async () => {
      prismaMock.orderItem.groupBy.mockResolvedValue([
         { productId: 'p1', _sum: { count: 12 } },
         { productId: 'p-missing', _sum: { count: null } },
      ])
      prismaMock.product.findMany.mockResolvedValue([
         { id: 'p1', title: 'ماوس', images: [] },
      ])

      const top = await getTopProducts(range7d, 5)

      expect(top).toEqual([
         { productId: 'p1', title: 'ماوس', image: null, quantity: 12 },
         { productId: 'p-missing', title: '', image: null, quantity: 0 },
      ])
      expect(prismaMock.orderItem.groupBy).toHaveBeenCalledWith(
         expect.objectContaining({ take: 5 })
      )
   })
})

const at = (minutesAgo: number) => new Date(NOW.getTime() - minutesAgo * 60_000)

describe('getRecentActivity', () => {
   it('merges the three sources sorted by time desc and slices to take', async () => {
      prismaMock.order.findMany.mockResolvedValue([
         { id: 'o1', number: 11, createdAt: at(10) },
         { id: 'o2', number: 12, createdAt: at(90) },
      ])
      prismaMock.user.findMany.mockResolvedValue([
         {
            id: 'u1',
            name: null,
            email: 'late@x.c',
            phone: null,
            createdAt: at(30),
         },
      ])
      prismaMock.payment.findMany.mockResolvedValue([
         { id: 'pay1', number: 21, createdAt: at(5) },
      ])

      const activity = await getRecentActivity(range7d, 3)

      expect(activity.map((item) => item.id)).toEqual([
         'payment-pay1',
         'order-o1',
         'customer-u1',
      ])
      expect(activity[2].reference).toBe('late@x.c')
   })

   it('uses the phone when a new customer has no name or email', async () => {
      prismaMock.order.findMany.mockResolvedValue([])
      prismaMock.user.findMany.mockResolvedValue([
         {
            id: 'u2',
            name: null,
            email: null,
            phone: '0912-0000000',
            createdAt: new Date(NOW.getTime() - 60_000),
         },
      ])
      prismaMock.payment.findMany.mockResolvedValue([])

      const activity = await getRecentActivity(range7d)

      expect(activity).toHaveLength(1)
      expect(activity[0].reference).toBe('0912-0000000')
   })

   it('falls back to an empty name when nothing is known about the customer', async () => {
      prismaMock.order.findMany.mockResolvedValue([])
      prismaMock.user.findMany.mockResolvedValue([
         {
            id: 'u3',
            name: null,
            email: null,
            phone: null,
            createdAt: new Date(NOW.getTime() - 60_000),
         },
      ])
      prismaMock.payment.findMany.mockResolvedValue([])

      const [item] = await getRecentActivity(range7d)

      expect(item.reference).toBe('')
   })
})

describe('getStoreCounters', () => {
   it('returns product, in-stock, category, brand and banner counts', async () => {
      prismaMock.product.count.mockImplementation((args?: {
         where?: { stock?: unknown }
      }) => Promise.resolve(args?.where ? 3 : 9))
      prismaMock.category.count.mockResolvedValue(4)
      prismaMock.brand.count.mockResolvedValue(2)
      prismaMock.banner.count.mockResolvedValue(1)

      await expect(getStoreCounters()).resolves.toEqual({
         products: 9,
         inStockProducts: 3,
         categories: 4,
         brands: 2,
         banners: 1,
      })
   })
})

describe('getSetupStatus', () => {
   it('reports an incomplete store as not set up', async () => {
      prismaMock.product.count.mockResolvedValue(0)
      prismaMock.order.count.mockResolvedValue(0)
      prismaMock.shippingMethod.count.mockResolvedValue(0)
      prismaMock.paymentProvider.count.mockResolvedValue(0)

      await expect(getSetupStatus()).resolves.toEqual({
         hasProducts: false,
         hasOrders: false,
         hasShippingMethod: false,
         hasPaymentProvider: false,
      })
   })

   it('reports a fully set-up store', async () => {
      prismaMock.product.count.mockResolvedValue(12)
      prismaMock.order.count.mockResolvedValue(40)
      prismaMock.shippingMethod.count.mockResolvedValue(1)
      prismaMock.paymentProvider.count.mockResolvedValue(1)

      const status = await getSetupStatus()

      expect(status).toEqual({
         hasProducts: true,
         hasOrders: true,
         hasShippingMethod: true,
         hasPaymentProvider: true,
      })
   })
})

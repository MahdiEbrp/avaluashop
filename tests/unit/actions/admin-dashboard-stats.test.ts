import { getAdminDashboardStats } from '@/actions/get-admin-dashboard-stats'

import { prismaMock } from '../support/db'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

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

   it('aggregates every live card stat in a single pass', async () => {
      prismaMock.order.count.mockResolvedValue(7)
      prismaMock.order.findMany.mockResolvedValue([
         { payable: 120.5 },
         { payable: 79.5 },
      ])
      prismaMock.product.count.mockImplementation(
         (args?: { where?: unknown }) => Promise.resolve(args ? 3 : 42)
      )
      prismaMock.category.count.mockResolvedValue(8)
      prismaMock.brand.count.mockResolvedValue(9)
      prismaMock.payment.count.mockResolvedValue(11)
      prismaMock.user.count.mockResolvedValue(13)
      prismaMock.banner.count.mockResolvedValue(2)
      prismaMock.discountCode.count.mockResolvedValue(5)
      prismaMock.shippingMethod.count.mockResolvedValue(6)

      await expect(getAdminDashboardStats()).resolves.toEqual({
         revenue: 200,
         paidOrders: 7,
         products: 42,
         inStockProducts: 3,
         categories: 8,
         brands: 9,
         successfulPayments: 11,
         customers: 13,
         banners: 2,
         activeDiscountCodes: 5,
         activeShippingMethods: 6,
      })

      expect(prismaMock.order.count).toHaveBeenCalledWith({
         where: { isPaid: true },
      })
      expect(prismaMock.order.findMany).toHaveBeenCalledWith({
         where: { isPaid: true },
         select: { payable: true },
      })
      expect(prismaMock.product.count).toHaveBeenCalledWith({
         where: { isAvailable: true, stock: { gt: 0 } },
      })
      expect(prismaMock.payment.count).toHaveBeenCalledWith({
         where: { isSuccessful: true },
      })
      expect(prismaMock.shippingMethod.count).toHaveBeenCalledWith({
         where: { isActive: true },
      })

      const discountArgs = prismaMock.discountCode.count.mock.calls[0]?.[0] as {
         where: {
            stock: { gt: number }
            startDate: { lte: Date }
            endDate: { gte: Date }
         }
      }
      expect(discountArgs.where.stock).toEqual({ gt: 0 })
      expect(discountArgs.where.startDate.lte).toBeInstanceOf(Date)
      expect(discountArgs.where.endDate.gte).toBeInstanceOf(Date)
   })

   it('reports zero revenue and zeroed counters for an empty shop', async () => {
      prismaMock.order.count.mockResolvedValue(0)
      prismaMock.order.findMany.mockResolvedValue([])
      prismaMock.product.count.mockResolvedValue(0)
      prismaMock.category.count.mockResolvedValue(0)
      prismaMock.brand.count.mockResolvedValue(0)
      prismaMock.payment.count.mockResolvedValue(0)
      prismaMock.user.count.mockResolvedValue(0)
      prismaMock.banner.count.mockResolvedValue(0)
      prismaMock.discountCode.count.mockResolvedValue(0)
      prismaMock.shippingMethod.count.mockResolvedValue(0)

      await expect(getAdminDashboardStats()).resolves.toEqual({
         revenue: 0,
         paidOrders: 0,
         products: 0,
         inStockProducts: 0,
         categories: 0,
         brands: 0,
         successfulPayments: 0,
         customers: 0,
         banners: 0,
         activeDiscountCodes: 0,
         activeShippingMethods: 0,
      })
   })
})

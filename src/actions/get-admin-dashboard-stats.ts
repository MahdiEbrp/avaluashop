import prisma from '@/lib/prisma'

export interface AdminDashboardStats {
   revenue: number
   paidOrders: number
   products: number
   inStockProducts: number
   categories: number
   brands: number
   successfulPayments: number
   customers: number
   banners: number
   activeDiscountCodes: number
   activeShippingMethods: number
}

/**
 * Live counters shown on the admin dashboard cards. Follows the same
 * "paid orders / payable amount" definitions as the sales actions so the
 * numbers match every other screen in the panel.
 */
export const getAdminDashboardStats =
   async (): Promise<AdminDashboardStats> => {
      const now = new Date()
      const [
         paidOrders,
         revenueOrders,
         products,
         inStockProducts,
         categories,
         brands,
         successfulPayments,
         customers,
         banners,
         activeDiscountCodes,
         activeShippingMethods,
      ] = await Promise.all([
         prisma.order.count({ where: { isPaid: true } }),
         prisma.order.findMany({
            where: { isPaid: true },
            select: { payable: true },
         }),
         prisma.product.count(),
         prisma.product.count({
            where: { isAvailable: true, stock: { gt: 0 } },
         }),
         prisma.category.count(),
         prisma.brand.count(),
         prisma.payment.count({ where: { isSuccessful: true } }),
         prisma.user.count(),
         prisma.banner.count(),
         prisma.discountCode.count({
            where: {
               stock: { gt: 0 },
               startDate: { lte: now },
               endDate: { gte: now },
            },
         }),
         prisma.shippingMethod.count({ where: { isActive: true } }),
      ])

      return {
         revenue: revenueOrders.reduce(
            (total, order) => total + order.payable,
            0
         ),
         paidOrders,
         products,
         inStockProducts,
         categories,
         brands,
         successfulPayments,
         customers,
         banners,
         activeDiscountCodes,
         activeShippingMethods,
      }
   }

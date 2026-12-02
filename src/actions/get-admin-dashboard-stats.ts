import prisma from '@/lib/prisma'
import { startOfMonth, subMonths } from 'date-fns-jalali'

export interface AdminKpi {
   /** Current all-time (or currently-active) value. */
   value: number
   /** Month-over-month change in percent (created this Jalali month vs
    *  previous), or null when there is no meaningful baseline. */
   deltaPct: number | null
}

export interface AdminDashboardStats {
   revenue: AdminKpi
   paidOrders: AdminKpi
   products: AdminKpi
   inStockProducts: number
   categories: AdminKpi
   brands: AdminKpi
   successfulPayments: AdminKpi
   customers: AdminKpi
   banners: AdminKpi
   activeDiscountCodes: AdminKpi
   activeShippingMethods: AdminKpi
}

const monthDelta = (current: number, previous: number): number | null => {
   if (previous > 0) {
      return Math.round(((current - previous) / previous) * 100)
   }
   return current > 0 ? 100 : null
}

/**
 * Live KPI counters for the admin dashboard. Every metric reports its current
 * value plus the month-over-month change (created this Jalali month vs last),
 * following the same "paid orders / payable amount" definitions as the rest
 * of the panel.
 */
export const getAdminDashboardStats =
   async (): Promise<AdminDashboardStats> => {
      const now = new Date()
      const thisMonth = startOfMonth(now)
      const lastMonth = startOfMonth(subMonths(now, 1))

      const createdThisMonth = { createdAt: { gte: thisMonth } }
      const createdLastMonth = {
         createdAt: { gte: lastMonth, lt: thisMonth },
      }

      const [
         revenueAll,
         revenueThis,
         revenueLast,
         paidOrders,
         paidOrdersThis,
         paidOrdersLast,
         products,
         productsThis,
         productsLast,
         inStockProducts,
         categories,
         categoriesThis,
         categoriesLast,
         brands,
         successfulPayments,
         successfulPaymentsThis,
         successfulPaymentsLast,
         customers,
         customersThis,
         customersLast,
         banners,
         bannersThis,
         bannersLast,
         activeDiscountCodes,
         discountCodesThis,
         discountCodesLast,
         activeShippingMethods,
         shippingMethodsThis,
         shippingMethodsLast,
      ] = await Promise.all([
         prisma.order.findMany({
            where: { isPaid: true },
            select: { payable: true },
         }),
         prisma.order.findMany({
            where: { isPaid: true, ...createdThisMonth },
            select: { payable: true },
         }),
         prisma.order.findMany({
            where: { isPaid: true, ...createdLastMonth },
            select: { payable: true },
         }),
         prisma.order.count({ where: { isPaid: true } }),
         prisma.order.count({ where: { isPaid: true, ...createdThisMonth } }),
         prisma.order.count({ where: { isPaid: true, ...createdLastMonth } }),
         prisma.product.count(),
         prisma.product.count({ where: createdThisMonth }),
         prisma.product.count({ where: createdLastMonth }),
         prisma.product.count({
            where: { isAvailable: true, stock: { gt: 0 } },
         }),
         prisma.category.count(),
         prisma.category.count({ where: createdThisMonth }),
         prisma.category.count({ where: createdLastMonth }),
         prisma.brand.count(),
         prisma.payment.count({ where: { isSuccessful: true } }),
         prisma.payment.count({
            where: { isSuccessful: true, ...createdThisMonth },
         }),
         prisma.payment.count({
            where: { isSuccessful: true, ...createdLastMonth },
         }),
         prisma.user.count(),
         prisma.user.count({ where: createdThisMonth }),
         prisma.user.count({ where: createdLastMonth }),
         prisma.banner.count(),
         prisma.banner.count({ where: createdThisMonth }),
         prisma.banner.count({ where: createdLastMonth }),
         prisma.discountCode.count({
            where: {
               stock: { gt: 0 },
               startDate: { lte: now },
               endDate: { gte: now },
            },
         }),
         prisma.discountCode.count({ where: createdThisMonth }),
         prisma.discountCode.count({ where: createdLastMonth }),
         prisma.shippingMethod.count({ where: { isActive: true } }),
         prisma.shippingMethod.count({ where: createdThisMonth }),
         prisma.shippingMethod.count({ where: createdLastMonth }),
      ])

      const sumPayable = (orders: { payable: number }[]) =>
         orders.reduce((total, order) => total + order.payable, 0)

      return {
         revenue: {
            value: sumPayable(revenueAll),
            deltaPct: monthDelta(sumPayable(revenueThis), sumPayable(revenueLast)),
         },
         paidOrders: {
            value: paidOrders,
            deltaPct: monthDelta(paidOrdersThis, paidOrdersLast),
         },
         products: {
            value: products,
            deltaPct: monthDelta(productsThis, productsLast),
         },
         inStockProducts,
         categories: {
            value: categories,
            deltaPct: monthDelta(categoriesThis, categoriesLast),
         },
         // Brands carry no timestamps in the schema, so month-over-month
         // growth is intentionally reported as "no data".
         brands: { value: brands, deltaPct: null },
         successfulPayments: {
            value: successfulPayments,
            deltaPct: monthDelta(successfulPaymentsThis, successfulPaymentsLast),
         },
         customers: {
            value: customers,
            deltaPct: monthDelta(customersThis, customersLast),
         },
         banners: { value: banners, deltaPct: monthDelta(bannersThis, bannersLast) },
         activeDiscountCodes: {
            value: activeDiscountCodes,
            deltaPct: monthDelta(discountCodesThis, discountCodesLast),
         },
         activeShippingMethods: {
            value: activeShippingMethods,
            deltaPct: monthDelta(shippingMethodsThis, shippingMethodsLast),
         },
      }
   }

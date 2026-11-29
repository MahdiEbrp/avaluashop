import prisma from '@/lib/prisma'
import {
   addYears,
   eachMonthOfInterval,
   endOfYear,
   format,
   getMonth,
   startOfYear,
} from 'date-fns-jalali'

interface GraphData {
   name: string
   total: number
}

export const getGraphRevenue = async (): Promise<GraphData[]> => {
   const now = new Date()
   const yearStart = startOfYear(now)
   const paidOrders = await prisma.order.findMany({
      where: {
         isPaid: true,
         createdAt: {
            gte: yearStart,
            lt: startOfYear(addYears(now, 1)),
         },
      },
      select: { createdAt: true, payable: true },
   })

   const monthlyRevenue = Array.from({ length: 12 }, () => 0)

   for (const order of paidOrders) {
      monthlyRevenue[getMonth(order.createdAt)] += order.payable
   }

   return eachMonthOfInterval({
      start: yearStart,
      end: endOfYear(now),
   }).map((month, index) => ({
      name: format(month, 'LLLL'),
      total: monthlyRevenue[index],
   }))
}

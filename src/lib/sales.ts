import prisma from '@/lib/prisma'

/**
 * Units sold per product across settled orders (anything not cancelled or
 * refunded). Used by the Amazing Offers sell-through bar — a real number,
 * never an invented one.
 */

const EXCLUDED_STATUSES = [
   'Cancelled',
   'RefundProcessing',
   'RefundCompleted',
   'Denied',
] as const

export async function getSoldCounts(
   productIds: string[]
): Promise<Map<string, number>> {
   const ids = [...new Set(productIds.filter(Boolean))]
   if (ids.length === 0) return new Map()

   const grouped = await prisma.orderItem.groupBy({
      by: ['productId'],
      where: {
         productId: { in: ids },
         order: { status: { notIn: [...EXCLUDED_STATUSES] } },
      },
      _sum: { count: true },
   })

   const counts = new Map<string, number>()
   for (const row of grouped) {
      counts.set(row.productId, row._sum.count ?? 0)
   }

   return counts
}

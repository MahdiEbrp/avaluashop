import { adminId } from '@/lib/require-admin'
import {
   ORDERS_PAGE_SIZE,
   buildOrderWhere,
   getOrderBy,
   parseOrdersQuery,
} from '@/lib/admin/orders'
import prisma from '@/lib/prisma'
import { NextResponse } from 'next/server'

/**
 * JSON twin of the /admin/orders RSC page — same query contract, same Prisma
 * where/orderBy (see `src/lib/admin/orders.ts`). The page talks to the
 * database directly; this route exists for XHR/fetch clients (e.g. an admin
 * SPA or an export tool) that need the identical filter set.
 */
export async function GET(req: Request) {
   if (!adminId(req)) {
      return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })
   }

   try {
      const { searchParams } = new URL(req.url)
      const query = parseOrdersQuery({
         userId: searchParams.get('userId') ?? undefined,
         q: searchParams.get('q') ?? undefined,
         number: searchParams.get('number') ?? undefined,
         isPaid: searchParams.get('isPaid') ?? undefined,
         brand: searchParams.get('brand') ?? undefined,
         category: searchParams.get('category') ?? undefined,
         minPayable: searchParams.get('minPayable') ?? undefined,
         maxPayable: searchParams.get('maxPayable') ?? undefined,
         from: searchParams.get('from') ?? undefined,
         to: searchParams.get('to') ?? undefined,
         sort: searchParams.get('sort') ?? undefined,
         page: searchParams.get('page') ?? undefined,
      })
      const where = buildOrderWhere(query)

      const [total, orders] = await Promise.all([
         prisma.order.count({ where }),
         prisma.order.findMany({
            where,
            select: {
               id: true,
               number: true,
               payable: true,
               isPaid: true,
               status: true,
               createdAt: true,
               user: { select: { id: true, name: true, phone: true, email: true } },
            },
            orderBy: getOrderBy(query.sort),
            skip: (query.page - 1) * ORDERS_PAGE_SIZE,
            take: ORDERS_PAGE_SIZE,
         }),
      ])

      return NextResponse.json(
         {
            orders,
            total,
            page: query.page,
            totalPages: Math.max(1, Math.ceil(total / ORDERS_PAGE_SIZE)),
         },
         { headers: { 'Cache-Control': 'private, no-store' } }
      )
   } catch (error) {
      console.error('[ADMIN_ORDERS_GET]', error)

      return NextResponse.json({ message: 'ORDERS_READ_FAILED' }, { status: 500 })
   }
}

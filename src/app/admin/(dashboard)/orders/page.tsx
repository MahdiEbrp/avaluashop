import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { AdminStats } from '@/components/admin/shared/stats'
import {
   ORDERS_PAGE_SIZE,
   type OrdersSearchParams,
   buildOrderWhere,
   buildOrdersPageUrl,
   getOrderBy,
   hasActiveOrderFilters,
   parseOrdersQuery,
} from '@/lib/admin/orders'
import prisma from '@/lib/prisma'
import { format } from 'date-fns-jalali'
import {
   CheckCircle2Icon,
   ShoppingCartIcon,
   TriangleAlertIcon,
   WalletIcon,
} from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import Link from 'next/link'

import { OrderFilters } from './components/filters'
import type { OrderColumn } from './components/table'
import { OrderTable } from './components/table'

export const dynamic = 'force-dynamic'

export default async function OrdersPage({
   searchParams,
}: Readonly<{
   searchParams?: Promise<OrdersSearchParams>
}> = {}) {
   const params = (await searchParams) ?? {}
   const query = parseOrdersQuery(params)
   const [t, commonT] = await Promise.all([
      getTranslations('adminOrders'),
      getTranslations('common'),
   ])
   const where = buildOrderWhere(query)

   const [
      totalOrders,
      totalPaid,
      totalPending,
      revenueAggregate,
      filteredCount,
      orders,
   ] = await Promise.all([
      prisma.order.count(),
      prisma.order.count({ where: { isPaid: true } }),
      prisma.order.count({ where: { isPaid: false } }),
      prisma.order.aggregate({
         _sum: { payable: true },
         where: { isPaid: true },
      }),
      prisma.order.count({ where }),
      prisma.order.findMany({
         where,
         select: {
            id: true,
            number: true,
            createdAt: true,
            payable: true,
            isPaid: true,
            status: true,
         },
         skip: (query.page - 1) * ORDERS_PAGE_SIZE,
         take: ORDERS_PAGE_SIZE,
         orderBy: getOrderBy(query.sort),
      }),
   ])

   const totalPages = Math.max(1, Math.ceil(filteredCount / ORDERS_PAGE_SIZE))
   const nf = new Intl.NumberFormat('fa-IR')
   /* Unit doubles default aggregate() to null — treat it as "no revenue yet". */
   const paidRevenue = revenueAggregate?._sum?.payable ?? 0
   const formattedOrders: OrderColumn[] = orders.map((order) => {
      const formattedDate = format(order.createdAt, 'P')
      return {
         id: order.id,
         number: t('orderNumberItem', { number: nf.format(order.number) }),
         date: formattedDate,
         payable: commonT('toman', {
            amount: nf.format(Math.round(order.payable)),
         }),
         isPaid: order.isPaid,
         status: order.status,
         createdAt: formattedDate,
      }
   })

   return (
      <div className="space-y-4 py-5 sm:py-6">
         <AdminPageHeader
            title={t('pageTitle', { count: nf.format(filteredCount) })}
            description={t('pageDescription')}
         />

         <AdminStats
            items={[
               {
                  id: 'total',
                  label: t('statsTotal'),
                  value: nf.format(totalOrders),
                  icon: ShoppingCartIcon,
               },
               {
                  id: 'paid',
                  label: t('statsPaid'),
                  value: nf.format(totalPaid),
                  tone: 'success',
                  icon: CheckCircle2Icon,
               },
               {
                  id: 'pending',
                  label: t('statsPending'),
                  value: nf.format(totalPending),
                  tone: 'warning',
                  icon: TriangleAlertIcon,
               },
               {
                  id: 'revenue',
                  label: t('statsRevenue'),
                  value: nf.format(Math.round(paidRevenue)),
                  icon: WalletIcon,
               },
            ]}
         />

         <OrderFilters />

         <OrderTable
            data={formattedOrders}
            hasActiveFilters={hasActiveOrderFilters(query)}
         />

         <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">
               {t('pageOf', {
                  page: nf.format(query.page),
                  totalPages: nf.format(totalPages),
               })}
            </span>
            <div className="flex gap-2">
               {query.page > 1 ? (
                  <Link
                     className="rounded-lg border border-border px-3 py-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                     href={buildOrdersPageUrl(params, query.page - 1)}
                  >
                     {commonT('previous')}
                  </Link>
               ) : (
                  <span
                     aria-disabled="true"
                     className="rounded-lg border border-border px-3 py-2 text-muted-foreground/60"
                  >
                     {commonT('previous')}
                  </span>
               )}
               {query.page < totalPages ? (
                  <Link
                     className="rounded-lg border border-border px-3 py-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                     href={buildOrdersPageUrl(params, query.page + 1)}
                  >
                     {commonT('next')}
                  </Link>
               ) : (
                  <span
                     aria-disabled="true"
                     className="rounded-lg border border-border px-3 py-2 text-muted-foreground/60"
                  >
                     {commonT('next')}
                  </span>
               )}
            </div>
         </div>
      </div>
   )
}

import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { AdminStats } from '@/components/admin/shared/stats'
import type { Prisma } from '@/generated/prisma/client'
import prisma from '@/lib/prisma'
import {
   CheckCircle2Icon,
   ShoppingCartIcon,
   TriangleAlertIcon,
   WalletIcon,
} from 'lucide-react'
import { format } from 'date-fns-jalali'
import { getTranslations } from 'next-intl/server'
import Link from 'next/link'

import { OrderFilters } from './components/filters'
import type { OrderColumn } from './components/table'
import { OrderTable } from './components/table'

export const dynamic = 'force-dynamic'

const PAGE_SIZE = 12

interface SearchParams {
   userId?: string
   sort?: string
   isPaid?: string
   brand?: string
   category?: string
   page?: string
   minPayable?: string
   maxPayable?: string
}

function getOrderBy(sort?: string): Prisma.OrderOrderByWithRelationInput {
   if (sort === 'highest_payable') return { payable: 'desc' }
   if (sort === 'lowest_payable') return { payable: 'asc' }
   return { createdAt: 'desc' }
}

function buildPageUrl(params: SearchParams, page: number) {
   const query = new URLSearchParams()
   for (const [key, value] of Object.entries({
      ...params,
      page: String(page),
   })) {
      if (value) query.set(key, value)
   }
   return `/admin/orders?${query.toString()}`
}

function buildPayableFilter(
   params: SearchParams
): Prisma.FloatFilter | undefined {
   const minPayable = params.minPayable ? Number(params.minPayable) : undefined
   const maxPayable = params.maxPayable ? Number(params.maxPayable) : undefined
   const hasMin = minPayable !== undefined && Number.isFinite(minPayable)
   const hasMax = maxPayable !== undefined && Number.isFinite(maxPayable)
   if (!hasMin && !hasMax) return undefined
   return {
      ...(hasMin ? { gte: minPayable } : {}),
      ...(hasMax ? { lte: maxPayable } : {}),
   }
}

function buildOrderWhere(params: SearchParams): Prisma.OrderWhereInput {
   const where: Prisma.OrderWhereInput = {}
   if (params.userId) where.userId = params.userId
   if (params.isPaid === 'true' || params.isPaid === 'false') {
      where.isPaid = params.isPaid === 'true'
   }
   const payable = buildPayableFilter(params)
   if (payable) where.payable = payable

   if (params.brand || params.category) {
      where.orderItems = {
         some: {
            product: {
               ...(params.brand
                  ? {
                       brand: {
                          title: {
                             contains: params.brand,
                             mode: 'insensitive',
                          },
                       },
                    }
                  : {}),
               ...(params.category
                  ? {
                       categories: {
                          some: {
                             title: {
                                contains: params.category,
                                mode: 'insensitive',
                             },
                          },
                       },
                    }
                  : {}),
            },
         },
      }
   }
   return where
}

const hasActiveFilters = (params: SearchParams): boolean =>
   Boolean(
      params.userId ||
         params.isPaid === 'true' ||
         params.isPaid === 'false' ||
         params.brand ||
         params.category ||
         (params.minPayable && Number.isFinite(Number(params.minPayable))) ||
         (params.maxPayable && Number.isFinite(Number(params.maxPayable)))
   )

export default async function OrdersPage({
   searchParams,
}: Readonly<{
   searchParams?: Promise<SearchParams>
}> = {}) {
   const params = (await searchParams) ?? {}
   const [t, commonT] = await Promise.all([
      getTranslations('adminOrders'),
      getTranslations('common'),
   ])
   const requestedPage = Number.parseInt(params.page ?? '1', 10)
   const page = Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1
   const where = buildOrderWhere(params)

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
         },
         skip: (page - 1) * PAGE_SIZE,
         take: PAGE_SIZE,
         orderBy: getOrderBy(params.sort),
      }),
   ])

   const totalPages = Math.max(1, Math.ceil(filteredCount / PAGE_SIZE))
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

         <OrderTable data={formattedOrders} hasActiveFilters={hasActiveFilters(params)} />

         <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">
               {t('pageOf', {
                  page: nf.format(page),
                  totalPages: nf.format(totalPages),
               })}
            </span>
            <div className="flex gap-2">
               {page > 1 ? (
                  <Link
                     className="rounded-lg border border-border px-3 py-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                     href={buildPageUrl(params, page - 1)}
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
               {page < totalPages ? (
                  <Link
                     className="rounded-lg border border-border px-3 py-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                     href={buildPageUrl(params, page + 1)}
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

import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { AdminStats } from '@/components/admin/shared/stats'
import prisma from '@/lib/prisma'
import {
   PAYMENTS_PAGE_SIZE,
   buildPaymentWhere,
   buildPaymentsPageUrl,
   getPaymentBy,
   hasActivePaymentFilters,
   parsePaymentsQuery,
   type PaymentsSearchParams,
} from '@/lib/admin/payments'
import {
   CheckCircle2Icon,
   CreditCardIcon,
   TriangleAlertIcon,
   WalletIcon,
} from 'lucide-react'
import { format } from 'date-fns-jalali'
import { getTranslations } from 'next-intl/server'
import Link from 'next/link'

import { PaymentFilters } from './components/filters'
import type { PaymentColumn } from './components/table'
import { PaymentTable } from './components/table'

export const dynamic = 'force-dynamic'

export default async function PaymentsPage({
   searchParams,
}: Readonly<{
   searchParams?: Promise<PaymentsSearchParams>
}> = {}) {
   const params = (await searchParams) ?? {}
   const query = parsePaymentsQuery(params)
   const [t, commonT] = await Promise.all([
      getTranslations('adminPayments'),
      getTranslations('common'),
   ])
   const where = buildPaymentWhere(query)

   const [
      totalPayments,
      totalSuccessful,
      totalFailed,
      successfulAggregate,
      filteredCount,
      payments,
   ] = await Promise.all([
      prisma.payment.count(),
      prisma.payment.count({ where: { isSuccessful: true } }),
      prisma.payment.count({ where: { isSuccessful: false } }),
      prisma.payment.aggregate({
         _sum: { payable: true },
         where: { isSuccessful: true },
      }),
      prisma.payment.count({ where }),
      prisma.payment.findMany({
         where,
         select: {
            id: true,
            number: true,
            status: true,
            payable: true,
            createdAt: true,
         },
         skip: (query.page - 1) * PAYMENTS_PAGE_SIZE,
         take: PAYMENTS_PAGE_SIZE,
         orderBy: getPaymentBy(query.sort),
      }),
   ])

   const totalPages = Math.max(1, Math.ceil(filteredCount / PAYMENTS_PAGE_SIZE))
   const nf = new Intl.NumberFormat('fa-IR')
   /* Unit doubles default aggregate() to null — treat it as "nothing yet". */
   const successfulAmount = successfulAggregate?._sum?.payable ?? 0
   const formattedPayments: PaymentColumn[] = payments.map((payment) => {
      const formattedDate = format(payment.createdAt, 'P')

      return {
         id: payment.id,
         number: t('paymentNumberItem', { number: nf.format(payment.number) }),
         status: payment.status,
         date: formattedDate,
         payable: commonT('toman', {
            amount: nf.format(Math.round(payment.payable)),
         }),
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
                  value: nf.format(totalPayments),
                  icon: CreditCardIcon,
               },
               {
                  id: 'successful',
                  label: t('statsSuccess'),
                  value: nf.format(totalSuccessful),
                  tone: 'success',
                  icon: CheckCircle2Icon,
               },
               {
                  id: 'failed',
                  label: t('statsFailed'),
                  value: nf.format(totalFailed),
                  tone: 'warning',
                  icon: TriangleAlertIcon,
               },
               {
                  id: 'revenue',
                  label: t('statsRevenue'),
                  value: nf.format(Math.round(successfulAmount)),
                  icon: WalletIcon,
               },
            ]}
         />

         <PaymentFilters />

         <PaymentTable
            data={formattedPayments}
            hasActiveFilters={hasActivePaymentFilters(query)}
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
                     href={buildPaymentsPageUrl(params, query.page - 1)}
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
                     href={buildPaymentsPageUrl(params, query.page + 1)}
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

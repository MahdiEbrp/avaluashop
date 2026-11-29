import prisma from '@/lib/prisma'
import { format } from 'date-fns-jalali'
import { getTranslations } from 'next-intl/server'

import { PaymentClient } from './components/client'
import type { PaymentColumn } from './components/columns'

export const dynamic = 'force-dynamic'

export default async function PaymentsPage() {
   const [t, commonT, payments] = await Promise.all([
      getTranslations('adminPayments'),
      getTranslations('common'),
      prisma.payment.findMany({
         where: {},
         select: {
            id: true,
            number: true,
            status: true,
            payable: true,
            isSuccessful: true,
            createdAt: true,
         },
         orderBy: {
            updatedAt: 'desc',
         },
      }),
   ])

   const nf = new Intl.NumberFormat('fa-IR')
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
         isSuccessful: payment.isSuccessful,
         createdAt: formattedDate,
      }
   })

   return <PaymentClient data={formattedPayments} />
}

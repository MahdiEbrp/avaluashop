import prisma from '@/lib/prisma'

import { PaymentClient } from './components/client'
import type { PaymentColumn } from './components/columns'

export const dynamic = 'force-dynamic'

export default async function PaymentsPage() {
   const payments = await prisma.payment.findMany({
      where: {},
      include: {
         provider: true,
         user: true,
         order: true,
      },
      orderBy: {
         updatedAt: 'desc',
      },
   })

   const formattedPayments: PaymentColumn[] = payments.map((payment) => ({
      id: payment.id,
      number: `پرداخت #${new Intl.NumberFormat('fa-IR').format(payment.number)}`,
      status: payment.status,
      date: payment.createdAt.toLocaleDateString('fa-IR'),
      payable: `${new Intl.NumberFormat('fa-IR').format(Math.round(payment.payable))} تومان`,
      isSuccessful: payment.isSuccessful,
      createdAt: payment.createdAt.toLocaleDateString('fa-IR'),
   }))

   return <PaymentClient data={formattedPayments} />
}

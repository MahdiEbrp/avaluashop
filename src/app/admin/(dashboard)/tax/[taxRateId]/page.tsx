import prisma from '@/lib/prisma'
import { notFound } from 'next/navigation'

import { TaxForm } from '../components/tax-form'

export const dynamic = 'force-dynamic'

export default async function EditTaxPage({
   params,
}: Readonly<{ params: Promise<{ taxRateId: string }> }>) {
   const { taxRateId } = await params
   const rate = await prisma.taxRate.findUnique({
      where: { id: taxRateId },
      select: {
         id: true,
         title: true,
         rate: true,
         appliesToShipping: true,
         priority: true,
      },
   })
   if (!rate) notFound()

   return <TaxForm initialData={rate} />
}

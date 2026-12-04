import prisma from '@/lib/prisma'
import { notFound } from 'next/navigation'

import { ShippingForm } from '../components/shipping-form'

export const dynamic = 'force-dynamic'

export default async function EditShippingPage({
   params,
}: Readonly<{ params: Promise<{ methodId: string }> }>) {
   const { methodId } = await params
   const method = await prisma.shippingMethod.findUnique({
      where: { id: methodId },
      select: {
         id: true,
         code: true,
         title: true,
         description: true,
         type: true,
         amount: true,
         freeAbove: true,
         sortOrder: true,
         allowedCities: true,
      },
   })
   if (!method || method.type === 'CarrierCalculated') notFound()

   return <ShippingForm initialData={{ ...method, type: method.type }} />
}

import { serializeProvider } from '@/lib/admin/payment-providers'
import prisma from '@/lib/prisma'
import { notFound } from 'next/navigation'

import { GatewayForm } from '../components/gateway-form'

export const dynamic = 'force-dynamic'

export default async function EditGatewayPage({
   params,
}: Readonly<{ params: Promise<{ providerId: string }> }>) {
   const { providerId } = await params
   const row = await prisma.paymentProvider.findUnique({
      where: { id: providerId },
      select: {
         id: true,
         code: true,
         title: true,
         description: true,
         websiteUrl: true,
         isActive: true,
         /* Read by `serializeProvider`, which the form uses to know whether the
            row is a fake. */
         mode: true,
         settings: true,
         credentialsEncrypted: true,
         credentialsUpdatedAt: true,
      },
   })
   if (!row) notFound()

   const provider = serializeProvider(row)

   return (
      <GatewayForm
         initialData={{
            id: provider.id,
            title: provider.title,
            description: provider.description,
            websiteUrl: provider.websiteUrl,
            isActive: provider.isActive,
            sandbox: provider.sandbox,
            credentialsConfigured: provider.credentialsConfigured,
         }}
      />
   )
}

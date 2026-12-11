import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { adminOnly } from '@/lib/admin-scope'
import prisma from '@/lib/prisma'
import { getTranslations } from 'next-intl/server'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'

import { OwnerForm } from './owner-form'

export const dynamic = 'force-dynamic'
export default async function OwnerPage({
   params,
}: Readonly<{ params: Promise<{ ownerId: string }> }>) {
   const { ownerId } = await params
   const requestHeaders = await headers()
   if (
      requestHeaders.get('x-user-id') !== ownerId ||
      requestHeaders.get('x-user-role') !== 'admin'
   )
      notFound()
   const owner = await prisma.user.findFirst({
      where: { id: ownerId, ...adminOnly() },
      select: { id: true, name: true, email: true, phone: true },
   })
   if (!owner) notFound()
   const t = await getTranslations('adminUsers')
   return (
      <main className="space-y-4 py-5 sm:py-6" dir="rtl">
         <AdminPageHeader
            title={t('ownerDetail')}
            backHref="/admin/users"
            backLabel={t('pageDescription')}
         />
         <OwnerForm owner={owner} />
      </main>
   )
}

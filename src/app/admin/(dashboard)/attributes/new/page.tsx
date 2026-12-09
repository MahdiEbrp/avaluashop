import { AdminPageHeader } from '@/components/admin/shared/page-header'
import prisma from '@/lib/prisma'
import { getTranslations } from 'next-intl/server'

import { AttributeForm } from '../components/attribute-form'

export const dynamic = 'force-dynamic'

export default async function NewAttributePage() {
   const t = await getTranslations('adminAttributes')
   const groups = await prisma.attributeGroup.findMany({
      select: { id: true, name: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
   })

   return (
      <div className="space-y-4 py-5 sm:py-6">
         <AdminPageHeader
            title={t('createTitle')}
            description={t('createDesc')}
            backHref="/admin/attributes"
            backLabel={t('backToAttributes')}
         />
         <AttributeForm initialData={null} groups={groups} />
      </div>
   )
}

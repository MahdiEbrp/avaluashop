import { AdminPageHeader } from '@/components/admin/shared/page-header'
import prisma from '@/lib/prisma'
import { getTranslations } from 'next-intl/server'

import { GroupManager } from './components/group-manager'

export const dynamic = 'force-dynamic'

export default async function AttributeGroupsPage() {
   const t = await getTranslations('adminAttributes')
   const groups = await prisma.attributeGroup.findMany({
      select: {
         id: true,
         name: true,
         sortOrder: true,
         _count: { select: { definitions: true } },
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
   })

   return (
      <div className="space-y-4 py-5 sm:py-6">
         <AdminPageHeader
            title={t('groupsTitle')}
            description={t('groupsDescription')}
            backHref="/admin/attributes"
            backLabel={t('backToAttributes')}
         />
         <GroupManager
            groups={groups.map((group) => ({
               id: group.id,
               name: group.name,
               sortOrder: group.sortOrder,
               count: group._count.definitions,
            }))}
         />
      </div>
   )
}

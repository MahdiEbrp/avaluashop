import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { Card, CardContent } from '@/components/admin/ui/card'
import { getTranslations } from 'next-intl/server'

import { InviteAdminForm } from './invite-form'

export const dynamic = 'force-dynamic'

/**
 * The administrator invitation page.
 *
 * It asks for three things and no password. That is the whole design of
 * decision 1: the person being invited chooses their own password from the
 * emailed link, and the operator never sees or sets it.
 */
const NewOwnerPage = async () => {
   const t = await getTranslations('adminUsers')

   return (
      <div className="space-y-5 pb-12">
         <AdminPageHeader
            title={t('inviteTitle')}
            description={t('inviteDescription')}
            backHref="/admin/users"
            backLabel={t('backToList')}
         />
         <Card className="p-5">
            <CardContent>
               <InviteAdminForm />
            </CardContent>
         </Card>
      </div>
   )
}

export default NewOwnerPage

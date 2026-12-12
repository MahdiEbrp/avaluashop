import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { Card, CardContent } from '@/components/admin/ui/card'
import { getTranslations } from 'next-intl/server'

import { InviteAdminForm } from './invite-form'

export const dynamic = 'force-dynamic'

/**
 * The page that creates an administrator.
 *
 * The operator supplies the password, because the account must work the moment
 * it exists on a deployment whose mail transport may be down. Ten one-time
 * recovery codes come back once, so a forgotten password is a code away rather
 * than a database edit. Leaving the password empty keeps the older shape: a
 * mailed, 30-minute link.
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

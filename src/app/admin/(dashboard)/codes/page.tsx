import { Heading } from '@/components/admin/ui/heading'
import { Separator } from '@/components/admin/ui/separator'
import { useTranslations } from 'next-intl'

import { DiscountCodesClient } from './components/codes-client'

export const dynamic = 'force-dynamic'

export default function DiscountCodesPage() {
   const t = useTranslations('adminCodes')

   return (
      <div className="my-6 block space-y-4">
         <Heading title={t('pageTitle')} description={t('pageDescription')} />
         <Separator />
         <DiscountCodesClient />
      </div>
   )
}

'use client'

import { DataTable } from '@/components/admin/ui/data-table'
import { Heading } from '@/components/admin/ui/heading'
import { Separator } from '@/components/admin/ui/separator'
import { useTranslations } from 'next-intl'

import { PaymentColumn, columns } from './columns'

interface PaymentClientProps {
   data: PaymentColumn[]
}

export const PaymentClient: React.FC<PaymentClientProps> = ({ data }) => {
   const t = useTranslations('adminPayments')

   return (
      <div className="block space-y-4 my-6">
         <Heading
            title={t('pageTitle', {
               count: new Intl.NumberFormat('fa-IR').format(data.length),
            })}
            description={t('pageDescription')}
         />
         <Separator />
         <DataTable searchKey="products" columns={columns} data={data} />
      </div>
   )
}

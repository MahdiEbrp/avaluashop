import { Button } from '@/components/admin/ui/button'
import { Heading } from '@/components/admin/ui/heading'
import { Separator } from '@/components/admin/ui/separator'
import prisma from '@/lib/prisma'
import { format } from 'date-fns-jalali'
import { Plus } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import Link from 'next/link'

import { BannersClient, BannersColumn } from './components/table'

export const dynamic = 'force-dynamic'

export default async function BannersPage() {
   const [t, banners] = await Promise.all([
      getTranslations('adminBanners'),
      prisma.banner.findMany({
         orderBy: {
            createdAt: 'desc',
         },
      }),
   ])

   const formattedBanners: BannersColumn[] = banners.map((item) => ({
      id: item.id,
      label: item.label,
      createdAt: format(item.createdAt, 'P'),
   }))

   return (
      <div className="block space-y-4 my-6">
         <div className="flex items-center justify-between">
            <Heading
               title={t('pageTitle', {
                  count: new Intl.NumberFormat('fa-IR').format(banners.length),
               })}
               description={t('pageDescription')}
            />
            <Link href="/admin/banners/new">
               <Button>
                  <Plus className="me-2 h-4" /> {t('addNew')}
               </Button>
            </Link>
         </div>
         <Separator />
         <BannersClient data={formattedBanners} />
      </div>
   )
}

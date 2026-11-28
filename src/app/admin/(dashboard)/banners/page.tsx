import { Button } from '@/components/admin/ui/button'
import { Heading } from '@/components/admin/ui/heading'
import { Separator } from '@/components/admin/ui/separator'
import prisma from '@/lib/prisma'
import { Plus } from 'lucide-react'
import Link from 'next/link'

import { BannersClient, BannersColumn } from './components/table'

export const dynamic = 'force-dynamic'

export default async function BannersPage() {
   const banners = await prisma.banner.findMany({
      orderBy: {
         createdAt: 'desc',
      },
   })

   const formattedBanners: BannersColumn[] = banners.map((item) => ({
      id: item.id,
      label: item.label,
      createdAt: item.createdAt.toLocaleDateString('fa-IR'),
   }))

   return (
      <div className="block space-y-4 my-6">
         <div className="flex items-center justify-between">
            <Heading
               title={`بنرها (${new Intl.NumberFormat('fa-IR').format(banners.length)})`}
               description="مدیریت بنرهای فروشگاه"
            />
            <Link href="/admin/banners/new">
               <Button>
                  <Plus className="me-2 h-4" /> افزودن بنر جدید
               </Button>
            </Link>
         </div>
         <Separator />
         <BannersClient data={formattedBanners} />
      </div>
   )
}

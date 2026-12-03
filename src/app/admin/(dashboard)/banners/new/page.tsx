import { AdminPageHeader } from '@/components/admin/shared/page-header'
import prisma from '@/lib/prisma'

import { BannerForm } from '../components/banner-form'

export const dynamic = 'force-dynamic'

export default async function NewBannerPage() {
   const categories = await prisma.category.findMany({
      select: { id: true, title: true, parentId: true },
      orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
   })

   return (
      <div className="flex-col">
         <div className="flex-1 space-y-4 py-6">
            <AdminPageHeader
               title="بنر جدید"
               backHref="/admin/banners"
               backLabel="بازگشت به بنرها"
            />
            <BannerForm initialData={null} categories={categories} />
         </div>
      </div>
   )
}

import { AdminPageHeader } from '@/components/admin/shared/page-header'
import prisma from '@/lib/prisma'
import { notFound } from 'next/navigation'

import { BannerForm } from '../components/banner-form'

export const dynamic = 'force-dynamic'

const Page = async ({ params }: { params: Promise<{ bannerId: string }> }) => {
   const { bannerId } = await params

   const [banner, categories] = await Promise.all([
      prisma.banner.findUnique({
         where: { id: bannerId },
         include: { categories: true },
      }),
      prisma.category.findMany({
         select: { id: true, title: true, parentId: true },
         orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
      }),
   ])

   if (!banner) notFound()

   return (
      <div className="flex-col">
         <div className="flex-1 space-y-5 pb-12">
            <AdminPageHeader
               title={banner.label}
               backHref="/admin/banners"
               backLabel="بازگشت به بنرها"
            />
            <BannerForm initialData={banner} categories={categories} />
         </div>
      </div>
   )
}

export default Page

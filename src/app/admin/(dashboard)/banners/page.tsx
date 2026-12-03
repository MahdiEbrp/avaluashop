import prisma from '@/lib/prisma'

import { BannersManager } from './components/banners-manager'

export const dynamic = 'force-dynamic'

export default async function BannersPage() {
   const [banners, categories] = await Promise.all([
      prisma.banner.findMany({
         include: { categories: true },
         orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      }),
      prisma.category.findMany({
         select: { id: true, title: true, parentId: true },
         orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
      }),
   ])

   return <BannersManager banners={banners} categories={categories} />
}

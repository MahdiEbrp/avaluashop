import { Button } from '@/components/admin/ui/button'
import { Heading } from '@/components/admin/ui/heading'
import { Separator } from '@/components/admin/ui/separator'
import prisma from '@/lib/prisma'
import { Plus } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import Link from 'next/link'

import { CategoriesClient, CategoryColumn } from './components/table'

export const dynamic = 'force-dynamic'

export default async function CategoriesPage() {
   const [t, categories] = await Promise.all([
      getTranslations('adminCategories'),
      prisma.category.findMany({
         select: {
            id: true,
            title: true,
            _count: { select: { products: true } },
         },
         orderBy: { title: 'asc' },
      }),
   ])

   const formattedCategories: CategoryColumn[] = categories.map((category) => ({
      id: category.id,
      title: category.title,
      products: category._count.products,
   }))

   return (
      <div className="my-6 block space-y-4">
         <div className="flex items-center justify-between">
            <Heading
               title={t('pageTitle', {
                  count: new Intl.NumberFormat('fa-IR').format(
                     categories.length
                  ),
               })}
               description={t('pageDescription')}
            />
            <Link href="/admin/categories/new">
               <Button>
                  <Plus className="me-2 h-4" /> {t('addNew')}
               </Button>
            </Link>
         </div>
         <Separator />
         <CategoriesClient data={formattedCategories} />
      </div>
   )
}

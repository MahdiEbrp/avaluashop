import { Button } from '@/components/admin/ui/button'
import { Heading } from '@/components/admin/ui/heading'
import { Separator } from '@/components/admin/ui/separator'
import prisma from '@/lib/prisma'
import { Plus } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import Link from 'next/link'

import { type BrandColumn, BrandsClient } from './components/table'

export const dynamic = 'force-dynamic'

export default async function BrandsPage() {
   const [t, brands] = await Promise.all([
      getTranslations('adminBrands'),
      prisma.brand.findMany({
         select: {
            id: true,
            title: true,
            _count: { select: { products: true } },
         },
         orderBy: { title: 'asc' },
      }),
   ])

   const formattedBrands: BrandColumn[] = brands.map((brand) => ({
      id: brand.id,
      title: brand.title,
      products: brand._count.products,
   }))

   return (
      <div className="my-6 block space-y-4">
         <div className="flex items-center justify-between">
            <Heading
               title={t('pageTitle', {
                  count: new Intl.NumberFormat('fa-IR').format(brands.length),
               })}
               description={t('pageDescription')}
            />
            <Link href="/admin/brands/new">
               <Button>
                  <Plus className="me-2 h-4" /> {t('addNew')}
               </Button>
            </Link>
         </div>
         <Separator />
         <BrandsClient data={formattedBrands} />
      </div>
   )
}

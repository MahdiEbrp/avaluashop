import { Button } from '@/components/admin/ui/button'
import { Heading } from '@/components/admin/ui/heading'
import { Separator } from '@/components/admin/ui/separator'
import prisma from '@/lib/prisma'
import { formatter } from '@/lib/utils'
import { Plus } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import Link from 'next/link'

import { ProductColumn, ProductsTable } from './components/table'

export const dynamic = 'force-dynamic'

export default async function ProductsPage() {
   const [t, products] = await Promise.all([
      getTranslations('adminProducts'),
      prisma.product.findMany({
         select: {
            id: true,
            title: true,
            price: true,
            discount: true,
            stock: true,
            isAvailable: true,
            categories: { select: { title: true } },
            brand: { select: { title: true } },
            _count: { select: { orders: true } },
         },
         orderBy: { createdAt: 'desc' },
      }),
   ])

   const formattedProducts: ProductColumn[] = products.map((product) => ({
      id: product.id,
      title: product.title,
      price: formatter.format(product.price),
      discount: formatter.format(product.discount),
      category: product.categories[0]?.title ?? '—',
      sales: product._count.orders,
      stock: product.stock,
      isAvailable: product.isAvailable,
   }))

   return (
      <div className="block space-y-4 my-6">
         <div className="flex items-center justify-between">
            <Heading
               title={t('pageTitle', {
                  count: new Intl.NumberFormat('fa-IR').format(products.length),
               })}
               description={t('pageDescription')}
            />
            <Link href="/admin/products/new">
               <Button>
                  <Plus className="me-2 h-4" /> {t('addNew')}
               </Button>
            </Link>
         </div>
         <Separator />
         <ProductsTable data={formattedProducts} />
      </div>
   )
}

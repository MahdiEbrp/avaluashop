import { productCatalogInclude } from '@/app/api/admin/products/route'
import prisma from '@/lib/prisma'
import { notFound } from 'next/navigation'

import { ProductForm } from './components/product-form'

export const dynamic = 'force-dynamic'

export default async function ProductPage({
   params,
}: Readonly<{
   params: Promise<{ productId: string }>
}>) {
   const { productId } = await params

   const product = await prisma.product.findUnique({
      where: {
         id: productId,
      },
      /* Full catalog payload (options, variants, attribute values, status) —
         the wizard's specs & variants step hydrates from it. */
      include: productCatalogInclude,
   })

   if (!product) notFound()

   const [categories, brands] = await Promise.all([
      prisma.category.findMany({ orderBy: { title: 'asc' } }),
      prisma.brand.findMany({ orderBy: { title: 'asc' } }),
   ])

   return (
      <div className="flex-col">
         <div className="flex-1 space-y-4 pt-6 pb-12">
            <ProductForm
               categories={categories}
               brands={brands}
               initialData={product}
            />
         </div>
      </div>
   )
}

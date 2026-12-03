import prisma from '@/lib/prisma'

import { ProductForm } from '../[productId]/components/product-form'

export const dynamic = 'force-dynamic'

export default async function NewProductPage() {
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
               initialData={null}
            />
         </div>
      </div>
   )
}

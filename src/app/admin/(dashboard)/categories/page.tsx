import prisma from '@/lib/prisma'
import { buildCategoryTree, type FlatCategory } from '@/lib/category-tree'

import { CategoriesManager } from './components/categories-manager'

export const dynamic = 'force-dynamic'

export default async function CategoriesPage() {
   const categories = await prisma.category.findMany({
      select: {
         id: true,
         title: true,
         description: true,
         image: true,
         parentId: true,
         sortOrder: true,
         isActive: true,
         _count: { select: { products: true } },
      },
      orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
   })

   const flat: FlatCategory[] = categories.map((category) => ({
      id: category.id,
      title: category.title,
      description: category.description,
      image: category.image,
      parentId: category.parentId,
      sortOrder: category.sortOrder,
      isActive: category.isActive,
      productCount: category._count.products,
   }))
   const tree = buildCategoryTree(flat)

   return <CategoriesManager tree={tree} flat={flat} />
}

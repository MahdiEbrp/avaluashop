import prisma from '@/lib/prisma'
import { notFound } from 'next/navigation'
import { buildCategoryTree, type FlatCategory } from '@/lib/category-tree'

import { CategoryForm } from './components/category-form'

export const dynamic = 'force-dynamic'

const CategoryPage = async ({
   params,
}: {
   params: Promise<{ categoryId: string }>
}) => {
   const { categoryId } = await params

   const [category, categories] = await Promise.all([
      prisma.category.findUnique({
         where: { id: categoryId },
      }),
      prisma.category.findMany({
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
      }),
   ])

   if (!category) notFound()

   const flat: FlatCategory[] = categories.map((item) => ({
      id: item.id,
      title: item.title,
      description: item.description,
      image: item.image,
      parentId: item.parentId,
      sortOrder: item.sortOrder,
      isActive: item.isActive,
      productCount: item._count.products,
   }))
   const tree = buildCategoryTree(flat)

   return (
      <div className="flex-col">
         <div className="flex-1 space-y-5 pb-12">
            <CategoryForm initialData={category} tree={tree} />
         </div>
      </div>
   )
}

export default CategoryPage

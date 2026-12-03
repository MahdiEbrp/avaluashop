import prisma from '@/lib/prisma'
import {
   countCategoryNodes,
   filterCategoryTree,
   hasActiveCategoryFilters,
   parseCategoriesQuery,
   type CategoriesSearchParams,
} from '@/lib/admin/categories'
import { buildCategoryTree, type FlatCategory } from '@/lib/category-tree'

import { CategoriesManager } from './components/categories-manager'

export const dynamic = 'force-dynamic'

export default async function CategoriesPage({
   searchParams,
}: Readonly<{
   searchParams?: Promise<CategoriesSearchParams>
}> = {}) {
   const params = (await searchParams) ?? {}
   const query = parseCategoriesQuery(params)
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
   const visibleTree = filterCategoryTree(tree, query)
   const visibleCount = countCategoryNodes(visibleTree)

   return (
      <CategoriesManager
         tree={visibleTree}
         flat={flat}
         visibleCount={visibleCount}
         sort={query.sort}
         hasActiveFilters={hasActiveCategoryFilters(query)}
      />
   )
}

import prisma from '@/lib/prisma'
import {
   CATEGORIES_PAGE_SIZE,
   buildCategoriesPageUrl,
   countCategoryNodes,
   filterCategoryTree,
   hasActiveCategoryFilters,
   parseCategoriesQuery,
   type CategoriesSearchParams,
} from '@/lib/admin/categories'
import { buildCategoryTree, type FlatCategory } from '@/lib/category-tree'
import { getTranslations } from 'next-intl/server'
import Link from 'next/link'

import { CategoriesManager } from './components/categories-manager'

export const dynamic = 'force-dynamic'

export default async function CategoriesPage({
   searchParams,
}: Readonly<{
   searchParams?: Promise<CategoriesSearchParams>
}> = {}) {
   const params = (await searchParams) ?? {}
   const query = parseCategoriesQuery(params)
   const [t, commonT] = await Promise.all([
      getTranslations('adminCategories'),
      getTranslations('common'),
   ])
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

   /* Pagination slices the pruned roots so a subtree never straddles pages. */
   const totalPages = Math.max(
      1,
      Math.ceil(visibleTree.length / CATEGORIES_PAGE_SIZE)
   )
   const pageTree = visibleTree.slice(
      (query.page - 1) * CATEGORIES_PAGE_SIZE,
      query.page * CATEGORIES_PAGE_SIZE
   )
   const nf = new Intl.NumberFormat('fa-IR')

   return (
      <div className="space-y-4 py-5 sm:py-6">
         <CategoriesManager
            tree={pageTree}
            flat={flat}
            visibleCount={visibleCount}
            sort={query.sort}
            hasActiveFilters={hasActiveCategoryFilters(query)}
         />

         <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">
               {t('pageOf', {
                  page: nf.format(query.page),
                  totalPages: nf.format(totalPages),
               })}
            </span>
            <div className="flex gap-2">
               {query.page > 1 ? (
                  <Link
                     className="rounded-lg border border-border px-3 py-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                     href={buildCategoriesPageUrl(params, query.page - 1)}
                  >
                     {commonT('previous')}
                  </Link>
               ) : (
                  <span
                     aria-disabled="true"
                     className="rounded-lg border border-border px-3 py-2 text-muted-foreground/60"
                  >
                     {commonT('previous')}
                  </span>
               )}
               {query.page < totalPages ? (
                  <Link
                     className="rounded-lg border border-border px-3 py-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                     href={buildCategoriesPageUrl(params, query.page + 1)}
                  >
                     {commonT('next')}
                  </Link>
               ) : (
                  <span
                     aria-disabled="true"
                     className="rounded-lg border border-border px-3 py-2 text-muted-foreground/60"
                  >
                     {commonT('next')}
                  </span>
               )}
            </div>
         </div>
      </div>
   )
}

'use client'

import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { AdminStats } from '@/components/admin/shared/stats'
import { Button } from '@/components/admin/ui/button'
import type { CategorySort } from '@/lib/admin/categories'
import type { CategoryNode } from '@/lib/category-tree'
import messages from '@/message/fa.json'
import {
   CircleSlashIcon,
   FolderRootIcon,
   FolderTreeIcon,
   PackageIcon,
   PlusIcon,
} from 'lucide-react'
import { createTranslator } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'

import { AddCategoryDialog } from './add-category-dialog'
import { CategoryFilters } from './filters'
import { QuickEditDialog, type QuickEditTarget } from './quick-edit-dialog'
import { CategoryTable, type CategoryTreeItem } from './table'

const categoriesT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminCategories',
})
const nf = new Intl.NumberFormat('fa-IR')

interface CategoriesManagerProps {
   /** Page-sliced, already-pruned tree — what the user sees. */
   tree: CategoryNode[]
   /** Unfiltered flat list — the stats stay global on purpose. */
   flat: CategoryTreeItem[]
   /** Number of nodes still visible after filtering — the header count. */
   visibleCount: number
   sort: CategorySort
   hasActiveFilters: boolean
}

export function CategoriesManager({
   tree,
   flat,
   visibleCount,
   sort,
   hasActiveFilters,
}: Readonly<CategoriesManagerProps>) {
   const router = useRouter()
   const [quickEdit, setQuickEdit] = useState<QuickEditTarget | null>(null)
   const [addOpen, setAddOpen] = useState(false)
   const [addParentId, setAddParentId] = useState<string | null>(null)
   const [addParentTitle, setAddParentTitle] = useState<string | null>(null)

   const refresh = useCallback(() => {
      router.refresh()
   }, [router])

   const findTitle = useCallback(function findTitle(
      items: CategoryNode[],
      id: string
   ): string | null {
      for (const item of items) {
         if (item.id === id) return item.title
         const nested = findTitle(item.children, id)
         if (nested) return nested
      }
      return null
   },
   [])

   const totalProducts = flat.reduce((sum, item) => sum + item.productCount, 0)
   const inactive = flat.filter((item) => !item.isActive).length
   const rootCount = flat.filter((item) => item.parentId === null).length

   return (
      <>
         <AdminPageHeader
            title={categoriesT('pageTitle', { count: nf.format(visibleCount) })}
            description={categoriesT('pageDescription')}
            actions={
               <Button
                  type="button"
                  onClick={() => {
                     setAddParentId(null)
                     setAddParentTitle(null)
                     setAddOpen(true)
                  }}
               >
                  <PlusIcon className="me-2 h-4 w-4" aria-hidden="true" />
                  {categoriesT('addNew')}
               </Button>
            }
         />

         <AdminStats
            items={[
               {
                  id: 'total',
                  label: categoriesT('statsTotal'),
                  value: nf.format(flat.length),
                  icon: FolderTreeIcon,
               },
               {
                  id: 'roots',
                  label: categoriesT('statsRoots'),
                  value: nf.format(rootCount),
                  icon: FolderRootIcon,
               },
               {
                  id: 'products',
                  label: categoriesT('statsProducts'),
                  value: nf.format(totalProducts),
                  icon: PackageIcon,
               },
               {
                  id: 'inactive',
                  label: categoriesT('statsInactive'),
                  value: nf.format(inactive),
                  tone: inactive > 0 ? 'warning' : 'default',
                  icon: CircleSlashIcon,
               },
            ]}
         />

         <CategoryFilters />

         <CategoryTable
            tree={tree}
            sort={sort}
            hasActiveFilters={hasActiveFilters}
            onQuickEdit={(node) => {
               setQuickEdit({
                  id: node.id,
                  title: node.title,
                  description: node.description,
                  parentId: node.parentId,
               })
            }}
            onAddChild={(parentId) => {
               setAddParentId(parentId)
               setAddParentTitle(findTitle(tree, parentId))
               setAddOpen(true)
            }}
            onDeleted={refresh}
            onChanged={refresh}
         />

         <QuickEditDialog
            target={quickEdit}
            onOpenChange={(open) => {
               /* v8 ignore next -- radix only emits close events for a controlled dialog */
               if (!open) setQuickEdit(null)
            }}
            onSaved={refresh}
         />
         <AddCategoryDialog
            isOpen={addOpen}
            parentId={addParentId}
            parentTitle={addParentTitle}
            onOpenChange={setAddOpen}
            onSaved={refresh}
         />
      </>
   )
}

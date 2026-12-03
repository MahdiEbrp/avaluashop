'use client'

import { Button } from '@/components/admin/ui/button'
import { Badge } from '@/components/admin/ui/badge'
import { Checkbox } from '@/components/admin/ui/checkbox'
import type { CategorySort } from '@/lib/admin/categories'
import type { CategoryNode } from '@/lib/category-tree'
import messages from '@/message/fa.json'
import {
   ChevronDownIcon,
   ChevronRightIcon,
   ChevronUpIcon,
   EditIcon,
   PencilIcon,
   PlusIcon,
   Trash,
   XIcon,
} from 'lucide-react'
import { createTranslator } from 'next-intl'
import Link from 'next/link'
import { type ReactNode, useState } from 'react'
import { toast } from 'react-hot-toast'

const categoriesT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminCategories',
})
const commonT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'common',
})

export interface CategoryTreeItem {
   id: string
   title: string
   description: string | null
   image: string | null
   parentId: string | null
   sortOrder: number
   isActive: boolean
   productCount: number
}

interface RowHandlers {
   onReorder: (node: CategoryNode, offset: number) => void
   onDelete: (node: CategoryNode) => void
   onToggleActive: (node: CategoryNode, next: boolean) => void
   onQuickEdit: (node: CategoryNode) => void
   onAddChild: (node: CategoryNode) => void
}

interface TreeRowProps extends RowHandlers {
   node: CategoryNode
   depth: number
   expanded: Set<string>
   toggle: (id: string) => void
   showReorder: boolean
}

function TreeRow({
   node,
   depth,
   expanded,
   toggle,
   onReorder,
   onDelete,
   onToggleActive,
   onQuickEdit,
   onAddChild,
   showReorder,
}: Readonly<TreeRowProps>) {
   const hasChildren = node.children.length > 0
   const isExpanded = expanded.has(node.id)

   return (
      <li>
         <div
            className="tree-row-indent flex flex-wrap items-center gap-2 rounded-lg border border-transparent px-2 py-2 transition hover:border-border hover:bg-secondary/60"
            style={{ '--tree-depth': depth } as React.CSSProperties}
         >
            {hasChildren ? (
               <button
                  type="button"
                  className="rounded p-1 hover:bg-secondary"
                  onClick={() => {
                     toggle(node.id)
                  }}
                  aria-expanded={isExpanded}
                  aria-label={categoriesT(isExpanded ? 'treeCollapse' : 'treeExpand')}
               >
                  {isExpanded ? (
                     <ChevronDownIcon className="h-4 w-4" />
                  ) : (
                     <ChevronRightIcon className="h-4 w-4 rtl:-scale-x-100" />
                  )}
               </button>
            ) : (
               <span className="h-6 w-6" aria-hidden="true" />
            )}
            <Checkbox
               checked={node.isActive}
               aria-label={categoriesT('activeLabel')}
               onCheckedChange={(next) => {
                  onToggleActive(node, next === true)
               }}
            />
            <div className="min-w-0 flex-1">
               <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-medium">{node.title}</span>
                  <Badge variant="outline" className="tabular-nums text-3xs">
                     {categoriesT('treeProducts', { count: node.productCount })}
                  </Badge>
                  {node.isActive ? null : (
                     <Badge variant="secondary" className="text-3xs">
                        {categoriesT('activeDisabled')}
                     </Badge>
                  )}
               </div>
               {node.description ? (
                  <p className="truncate text-2xs text-muted-foreground">
                     {node.description}
                  </p>
               ) : null}
            </div>
            <div className="flex items-center gap-1">
               {showReorder ? (
                  <>
                     <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        title={categoriesT('moveUp')}
                        aria-label={categoriesT('moveUp')}
                        onClick={() => {
                           onReorder(node, -1)
                        }}
                     >
                        <ChevronUpIcon className="h-4 w-4" />
                     </Button>
                     <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        title={categoriesT('moveDown')}
                        aria-label={categoriesT('moveDown')}
                        onClick={() => {
                           onReorder(node, 1)
                        }}
                     >
                        <ChevronDownIcon className="h-4 w-4" />
                     </Button>
                  </>
               ) : null}
               <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  title={categoriesT('treeAddChild')}
                  aria-label={categoriesT('treeAddChild')}
                  onClick={() => {
                     onAddChild(node)
                  }}
               >
                  <PlusIcon className="h-4 w-4" />
               </Button>
               <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  title={categoriesT('treeQuickEdit')}
                  aria-label={categoriesT('treeQuickEdit')}
                  onClick={() => {
                     onQuickEdit(node)
                  }}
               >
                  <PencilIcon className="h-4 w-4" />
               </Button>
               <Link href={`/admin/categories/${node.id}`}>
                  <Button
                     type="button"
                     variant="outline"
                     size="icon"
                     title={commonT('edit')}
                     aria-label={commonT('edit')}
                  >
                     <EditIcon className="h-4 w-4" />
                  </Button>
               </Link>
               <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  title={commonT('delete')}
                  aria-label={commonT('delete')}
                  onClick={() => {
                     onDelete(node)
                  }}
               >
                  <Trash className="h-4 w-4 text-destructive" />
               </Button>
            </div>
         </div>
         {hasChildren && isExpanded ? (
            <ul>
               {node.children.map((child) => (
                  <TreeRow
                     key={child.id}
                     node={child}
                     depth={depth + 1}
                     expanded={expanded}
                     toggle={toggle}
                     onReorder={onReorder}
                     onDelete={onDelete}
                     onToggleActive={onToggleActive}
                     onQuickEdit={onQuickEdit}
                     onAddChild={onAddChild}
                     showReorder={showReorder}
                  />
               ))}
            </ul>
         ) : null}
      </li>
   )
}


export interface CategoryTreeProps {
   tree: CategoryNode[]
   /** «default» (sortOrder) enables the reorder buttons. */
   sort?: CategorySort
   /** True while any URL filter is active — expands matches and swaps the empty state. */
   hasActiveFilters?: boolean
   onQuickEdit: (node: CategoryNode) => void
   onAddChild: (parentId: string) => void
   onDeleted: () => void
   onChanged: () => void
}

export function CategoryTree({
   tree,
   sort = 'default',
   hasActiveFilters = false,
   onQuickEdit,
   onAddChild,
   onDeleted,
   onChanged,
}: Readonly<CategoryTreeProps>) {
   const showReorder = sort === 'default'
   const [expanded, setExpanded] = useState<Set<string>>(
      () => new Set(tree.map((node) => node.id))
   )

   const visible = tree
   const isFiltering = hasActiveFilters

   const toggle = (id: string) => {
      setExpanded((previous) => {
         const next = new Set(previous)
         if (next.has(id)) next.delete(id)
         else next.add(id)
         return next
      })
   }

   const reload = async (
      url: string,
      init: RequestInit,
      failureKey: string
   ): Promise<boolean> => {
      const response = await fetch(url, init)
      if (!response.ok) {
         toast.error(categoriesT(failureKey as Parameters<typeof categoriesT>[0]))
         return false
      }
      return true
   }

   const siblingsOf = (node: CategoryNode): CategoryNode[] => {
      /* An empty array is truthy, so an unmatched subtree has to signal
         "not found" with null — otherwise the search stops after the first
         non-matching branch and siblings later in the tree are never seen. */
      const locate = (
         nodes: CategoryNode[],
         parent: CategoryNode | null
      ): CategoryNode[] | null => {
         for (const candidate of nodes) {
            if (candidate.id === node.id) return parent ? parent.children : nodes
            const found = locate(candidate.children, candidate)
            if (found !== null) return found
         }
         return null
      }
      /* v8 ignore next -- every caller passes a node rendered from this tree */
      return locate(tree, null) ?? []
   }

   const onReorder = async (node: CategoryNode, offset: number) => {
      const siblings = siblingsOf(node)
      const index = siblings.findIndex((item) => item.id === node.id)
      const target = siblings[index + offset]
      if (!target) return

      /* Swap the sort keys only with the reorder endpoint; everything else is local. */
      const payload = [
         { id: node.id, parentId: node.parentId, sortOrder: target.sortOrder },
         { id: target.id, parentId: target.parentId, sortOrder: node.sortOrder },
      ]
      const ok = await reload(
         '/api/admin/categories/reorder',
         {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: payload }),
         },
         'reorderFailedToast'
      )
      if (ok) onChanged()
   }

   const onToggleActive = async (node: CategoryNode, next: boolean) => {
      const ok = await reload(
         `/api/admin/categories/${node.id}`,
         {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ isActive: next }),
         },
         'activeToggleFailedToast'
      )
      if (ok) onChanged()
   }

   const onDelete = async (node: CategoryNode) => {
      const ok = await reload(
         `/api/admin/categories/${node.id}`,
         { method: 'DELETE' },
         'deleteFailedToast'
      )
      if (ok) onDeleted()
   }

   let body: ReactNode
   if (visible.length > 0) {
      body = (
            <ul className="divide-y divide-border rounded-xl border border-border">
               {visible.map((node) => (
                  <TreeRow
                     key={node.id}
                     node={node}
                     depth={0}
                     expanded={isFiltering ? new Set(collectIds(visible)) : expanded}
                     toggle={toggle}
                     onReorder={(item, offset) => {
                        void onReorder(item, offset)
                     }}
                     onDelete={(item) => {
                        void onDelete(item)
                     }}
                     onToggleActive={(item, next) => {
                        void onToggleActive(item, next)
                     }}
                     onQuickEdit={onQuickEdit}
                     onAddChild={(item) => {
                        onAddChild(item.id)
                     }}
                     showReorder={showReorder}
                  />
               ))}
            </ul>
      )
   } else if (hasActiveFilters) {
      body = (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center">
               <p className="text-base font-semibold tracking-tight">
                  {categoriesT('treeEmptyFiltered')}
               </p>
               <Link href="/admin/categories" className="mt-1">
                  <Button size="sm" variant="outline">
                     <XIcon className="me-1.5 h-4 w-4" aria-hidden="true" />
                     {categoriesT('filterClear')}
                  </Button>
               </Link>
            </div>
      )
   } else {
      body = (
            <p className="rounded-xl border border-border py-8 text-center text-sm text-muted-foreground">
               {categoriesT('treeEmpty')}
            </p>
      )
   }

   return (
      <div className="space-y-2">
         {body}
         <p className="text-2xs text-muted-foreground">{categoriesT('treeHint')}</p>
      </div>
   )
}

function collectIds(nodes: CategoryNode[]): string[] {
   const ids: string[] = []
   const walk = (list: CategoryNode[]) => {
      for (const node of list) {
         ids.push(node.id)
         walk(node.children)
      }
   }
   walk(nodes)
   return ids
}

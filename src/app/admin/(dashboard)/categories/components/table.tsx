'use client'

import { Badge } from '@/components/admin/ui/badge'
import { Button } from '@/components/admin/ui/button'
import { Checkbox } from '@/components/admin/ui/checkbox'
import type { CategorySort } from '@/lib/admin/categories'
import type { CategoryNode } from '@/lib/category-tree'
import messages from '@/message/fa.json'
import {
   ChevronDownIcon,
   ChevronRightIcon,
   ChevronUpIcon,
   EyeIcon,
   FolderTreeIcon,
   PencilIcon,
   PlusIcon,
   SearchXIcon,
   Trash,
   XIcon,
} from 'lucide-react'
import { createTranslator } from 'next-intl'
import Link from 'next/link'
import { type CSSProperties, useState } from 'react'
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

interface RowProps extends RowHandlers {
   node: CategoryNode
   depth: number
   expanded: Set<string>
   toggle: (id: string) => void
   showReorder: boolean
}

function ProductCountBadge({ count }: Readonly<{ count: number }>) {
   return (
      <Badge variant="outline" className="tabular-nums text-xs">
         {categoriesT('treeProducts', { count })}
      </Badge>
   )
}

function InactiveBadge() {
   return (
      <Badge tone="neutral" className="text-xs">
         {categoriesT('activeDisabled')}
      </Badge>
   )
}

function ToggleCell({
   node,
   onToggleActive,
}: Readonly<{
   node: CategoryNode
   onToggleActive: (node: CategoryNode, next: boolean) => void
}>) {
   return (
      <span className="inline-flex items-center gap-2">
         <Checkbox
            checked={node.isActive}
            aria-label={categoriesT('activeLabel')}
            onCheckedChange={(next) => {
               onToggleActive(node, next === true)
            }}
         />
         <span className="text-2xs text-muted-foreground">
            {categoriesT(node.isActive ? 'statusActive' : 'statusInactive')}
         </span>
      </span>
   )
}

function RowActions({
   node,
   showReorder,
   onReorder,
   onAddChild,
   onQuickEdit,
   onDelete,
}: Readonly<{
   node: CategoryNode
   showReorder: boolean
}> &
   Pick<RowHandlers, 'onReorder' | 'onAddChild' | 'onQuickEdit' | 'onDelete'>) {
   return (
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
         <Button
            size="icon"
            variant="ghost"
            className="text-muted-foreground hover:text-foreground"
            asChild
         >
            <Link
               href={`/admin/categories/${node.id}`}
               aria-label={categoriesT('viewAction')}
               title={categoriesT('viewAction')}
            >
               <EyeIcon className="h-4 w-4" aria-hidden="true" />
            </Link>
         </Button>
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
   )
}

function TitleCell({
   node,
   depth,
   expanded,
   toggle,
}: Readonly<Pick<RowProps, 'node' | 'depth' | 'expanded' | 'toggle'>>) {
   const hasChildren = node.children.length > 0
   const isExpanded = expanded.has(node.id)

   return (
      <div
         className="tree-indent flex min-w-0 items-center gap-1.5"
         style={{ '--tree-indent': `${depth * 1.25}rem` } as CSSProperties}
      >
         {hasChildren ? (
            <button
               type="button"
               className="rounded p-1 hover:bg-secondary"
               onClick={() => {
                  toggle(node.id)
               }}
               aria-expanded={isExpanded}
               aria-label={categoriesT(
                  isExpanded ? 'treeCollapse' : 'treeExpand'
               )}
            >
               {isExpanded ? (
                  <ChevronDownIcon className="h-4 w-4" />
               ) : (
                  <ChevronRightIcon className="h-4 w-4 rtl:-scale-x-100" />
               )}
            </button>
         ) : (
            <span className="h-6 w-6 shrink-0" aria-hidden="true" />
         )}
         <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
               <span className="truncate font-semibold">{node.title}</span>
               {node.description ? (
                  <span className="hidden max-w-56 truncate text-2xs text-muted-foreground xl:inline">
                     {node.description}
                  </span>
               ) : null}
               {node.isActive ? null : <InactiveBadge />}
            </div>
         </div>
      </div>
   )
}

function EmptyState({
   hasActiveFilters,
}: Readonly<{ hasActiveFilters: boolean }>) {
   if (!hasActiveFilters) {
      return (
         <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-secondary text-muted-foreground">
               <FolderTreeIcon className="h-7 w-7" aria-hidden="true" />
            </span>
            <p className="text-base font-semibold tracking-normal">
               {categoriesT('categoriesFreshTitle')}
            </p>
            <p className="max-w-md text-sm leading-6 text-muted-foreground">
               {categoriesT('categoriesFreshDescription')}
            </p>
         </div>
      )
   }

   return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center">
         <span className="grid h-14 w-14 place-items-center rounded-2xl bg-secondary text-muted-foreground">
            <SearchXIcon className="h-7 w-7" aria-hidden="true" />
         </span>
         <p className="text-base font-semibold tracking-normal">
            {categoriesT('categoriesEmptyTitle')}
         </p>
         <p className="max-w-md text-sm leading-6 text-muted-foreground">
            {categoriesT('categoriesEmptyDescription')}
         </p>
         <Button size="sm" variant="outline" asChild>
            <Link href="/admin/categories" className="mt-1">
               <XIcon className="me-1.5 h-4 w-4" aria-hidden="true" />
               {categoriesT('categoriesEmptyClear')}
            </Link>
         </Button>
      </div>
   )
}

export interface CategoryTableProps {
   /** Page-sliced tree after the URL filters pruned it — what the user sees. */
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

const nf = new Intl.NumberFormat('fa-IR')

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

function flattenVisible(
   nodes: CategoryNode[],
   expanded: Set<string>
): { node: CategoryNode; depth: number }[] {
   const rows: { node: CategoryNode; depth: number }[] = []
   const walk = (list: CategoryNode[], depth: number) => {
      for (const node of list) {
         rows.push({ node, depth })
         if (expanded.has(node.id)) walk(node.children, depth + 1)
      }
   }
   walk(nodes, 0)

   return rows
}

export function CategoryTable({
   tree,
   sort = 'default',
   hasActiveFilters = false,
   onQuickEdit,
   onAddChild,
   onDeleted,
   onChanged,
}: Readonly<CategoryTableProps>) {
   const showReorder = sort === 'default'
   const [expanded, setExpanded] = useState<Set<string>>(
      () => new Set(tree.map((node) => node.id))
   )
   const effectiveExpanded = hasActiveFilters
      ? new Set(collectIds(tree))
      : expanded
   const rows = flattenVisible(tree, effectiveExpanded)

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
         toast.error(
            categoriesT(failureKey as Parameters<typeof categoriesT>[0])
         )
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
            if (candidate.id === node.id)
               return parent ? parent.children : nodes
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
         {
            id: target.id,
            parentId: target.parentId,
            sortOrder: node.sortOrder,
         },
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

   if (rows.length === 0) {
      return <EmptyState hasActiveFilters={hasActiveFilters} />
   }

   return (
      <>
         {/* Desktop / tablet table */}
         <div className="bg-card hidden overflow-x-auto rounded-lg border border-border md:block">
            <table className="w-full min-w-160 text-sm">
               <thead className="bg-secondary/50">
                  <tr>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {categoriesT('colTitle')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {categoriesT('colProducts')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {categoriesT('colStatus')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {categoriesT('colActions')}
                     </th>
                  </tr>
               </thead>
               <tbody className="divide-y divide-border">
                  {rows.map(({ node, depth }) => (
                     <tr
                        key={node.id}
                        className="align-middle transition-colors hover:bg-muted/40"
                     >
                        <td className="px-3 py-2">
                           <TitleCell
                              node={node}
                              depth={depth}
                              expanded={effectiveExpanded}
                              toggle={toggle}
                           />
                        </td>
                        <td className="px-3 py-2 tabular-nums text-muted-foreground">
                           {nf.format(node.productCount)}
                        </td>
                        <td className="px-3 py-2">
                           <ToggleCell
                              node={node}
                              onToggleActive={(item, next) => {
                                 void onToggleActive(item, next)
                              }}
                           />
                        </td>
                        <td className="px-3 py-2">
                           <RowActions
                              node={node}
                              showReorder={showReorder}
                              onReorder={(item, offset) => {
                                 void onReorder(item, offset)
                              }}
                              onAddChild={(item) => {
                                 onAddChild(item.id)
                              }}
                              onQuickEdit={onQuickEdit}
                              onDelete={(item) => {
                                 void onDelete(item)
                              }}
                           />
                        </td>
                     </tr>
                  ))}
               </tbody>
            </table>
         </div>

         {/* Mobile cards */}
         <ul className="grid gap-2 md:hidden">
            {rows.map(({ node, depth }) => {
               const hasChildren = node.children.length > 0
               const isExpanded = effectiveExpanded.has(node.id)

               return (
                  <li
                     key={node.id}
                     className="rounded-lg border border-border bg-card p-3"
                  >
                     <div className="flex items-start justify-between gap-2">
                        <div
                           className="tree-indent flex min-w-0 items-center gap-1.5"
                           style={
                              {
                                 '--tree-indent': `${depth * 0.75}rem`,
                              } as CSSProperties
                           }
                        >
                           {hasChildren ? (
                              <button
                                 type="button"
                                 className="rounded p-1 hover:bg-secondary"
                                 onClick={() => {
                                    toggle(node.id)
                                 }}
                                 aria-expanded={isExpanded}
                                 aria-label={categoriesT(
                                    isExpanded ? 'treeCollapse' : 'treeExpand'
                                 )}
                              >
                                 {isExpanded ? (
                                    <ChevronDownIcon className="h-4 w-4" />
                                 ) : (
                                    <ChevronRightIcon className="h-4 w-4 rtl:-scale-x-100" />
                                 )}
                              </button>
                           ) : (
                              <span
                                 className="h-6 w-6 shrink-0"
                                 aria-hidden="true"
                              />
                           )}
                           <span className="truncate text-sm font-semibold">
                              {node.title}
                           </span>
                           {node.isActive ? null : <InactiveBadge />}
                        </div>
                        <ProductCountBadge count={node.productCount} />
                     </div>
                     {node.description ? (
                        <p
                           className="tree-indent mt-1 truncate text-2xs text-muted-foreground"
                           style={
                              {
                                 '--tree-indent': `${depth * 0.75 + 1.75}rem`,
                              } as CSSProperties
                           }
                        >
                           {node.description}
                        </p>
                     ) : null}
                     <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2">
                        <ToggleCell
                           node={node}
                           onToggleActive={(item, next) => {
                              void onToggleActive(item, next)
                           }}
                        />
                        <RowActions
                           node={node}
                           showReorder={showReorder}
                           onReorder={(item, offset) => {
                              void onReorder(item, offset)
                           }}
                           onAddChild={(item) => {
                              onAddChild(item.id)
                           }}
                           onQuickEdit={onQuickEdit}
                           onDelete={(item) => {
                              void onDelete(item)
                           }}
                        />
                     </div>
                  </li>
               )
            })}
         </ul>
      </>
   )
}

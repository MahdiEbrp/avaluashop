export interface CategoryNode {
   id: string
   title: string
   description: string | null
   image: string | null
   parentId: string | null
   sortOrder: number
   isActive: boolean
   productCount: number
   children: CategoryNode[]
}

export interface FlatCategory {
   id: string
   title: string
   description: string | null
   image: string | null
   parentId: string | null
   sortOrder: number
   isActive: boolean
   productCount: number
}

/** Builds a sorted tree from the flat list. Siblings sort by sortOrder, then title. */
export function buildCategoryTree(flat: FlatCategory[]): CategoryNode[] {
   const byId = new Map<string, CategoryNode>()
   for (const item of flat) {
      byId.set(item.id, { ...item, children: [] })
   }

   const roots: CategoryNode[] = []
   for (const node of byId.values()) {
      const parent = node.parentId ? byId.get(node.parentId) : undefined
      if (parent) {
         parent.children.push(node)
      } else {
         roots.push(node)
      }
   }

   const sortSiblings = (nodes: CategoryNode[]) => {
      nodes.sort(
         (a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title, 'fa')
      )
      for (const node of nodes) sortSiblings(node.children)
   }
   sortSiblings(roots)
   return roots
}

/** Ids of `nodeId` and all of its descendants (depth-first). */
export function collectSubtreeIds(
   flat: Pick<FlatCategory, 'id' | 'parentId'>[],
   nodeId: string
): Set<string> {
   const childrenByParent = new Map<string, string[]>()
   for (const item of flat) {
      if (!item.parentId) continue
      const bucket = childrenByParent.get(item.parentId) ?? []
      bucket.push(item.id)
      childrenByParent.set(item.parentId, bucket)
   }
   const subtree = new Set<string>([nodeId])
   const stack = [nodeId]
   while (stack.length > 0) {
      const current = stack.pop()
      /* v8 ignore next -- the while guard above proves the stack is non-empty */
      if (current === undefined) break
      for (const child of childrenByParent.get(current) ?? []) {
         if (!subtree.has(child)) {
            subtree.add(child)
            stack.push(child)
         }
      }
   }
   return subtree
}

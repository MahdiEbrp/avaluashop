import { wouldCreateCycle } from '@/lib/category-cycle'
import {
   buildCategoryPaths,
   buildCategoryTree,
   collectSubtreeIds,
   type FlatCategory,
} from '@/lib/category-tree'

import { prismaMock } from '../support/db'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

const flat = (
   id: string,
   parentId: string | null,
   sortOrder = 0,
   title = id
): FlatCategory => ({
   id,
   title,
   description: null,
   image: null,
   parentId,
   sortOrder,
   isActive: true,
   productCount: 0,
})

describe('buildCategoryTree', () => {
   it('nests children under their parents', () => {
      const tree = buildCategoryTree([
         flat('child', 'root'),
         flat('root', null),
         flat('grand', 'child'),
      ])

      expect(tree.map((node) => node.id)).toEqual(['root'])
      expect(tree[0].children.map((node) => node.id)).toEqual(['child'])
      expect(tree[0].children.at(0)?.children.map((node) => node.id)).toEqual([
         'grand',
      ])
   })

   it('orders siblings by sortOrder and then by Persian title', () => {
      const tree = buildCategoryTree([
         flat('b', null, 1, 'کفش'),
         flat('a', null, 1, 'آجر'),
         flat('c', null, 0, 'پالتو'),
      ])

      expect(tree.map((node) => node.id)).toEqual(['c', 'a', 'b'])
   })

   it('treats a child whose parent is not in the list as a root', () => {
      const tree = buildCategoryTree([flat('orphan', 'missing')])

      expect(tree.map((node) => node.id)).toEqual(['orphan'])
   })
})

describe('collectSubtreeIds', () => {
   it('collects the node and every descendant', () => {
      const ids = collectSubtreeIds(
         [
            flat('root', null),
            flat('a', 'root'),
            flat('b', 'a'),
            flat('sibling', null),
         ],
         'root'
      )

      expect([...ids].toSorted((a, b) => a.localeCompare(b))).toEqual(['a', 'b', 'root'])
   })

   it('collects nothing when the node has no children', () => {
      const ids = collectSubtreeIds([flat('leaf', 'other'), flat('other', null)], 'leaf')

      expect([...ids]).toEqual(['leaf'])
   })

   it('tolerates orphaned children pointing into the subtree', () => {
      const ids = collectSubtreeIds(
         [
            { id: 'x', parentId: 'ghost-parent' },
            { id: 'child', parentId: 'x' },
            { id: 'sibling', parentId: 'x' },
         ],
         'x'
      )

      expect([...ids].toSorted((a, b) => a.localeCompare(b))).toEqual(['child', 'sibling', 'x'])
   })

   it('terminates on cyclic input instead of looping forever', () => {
      const ids = collectSubtreeIds(
         [
            { id: 'a', parentId: 'b' },
            { id: 'b', parentId: 'a' },
         ],
         'a'
      )

      expect([...ids].toSorted((a, b) => a.localeCompare(b))).toEqual(['a', 'b'])
   })
})

describe('wouldCreateCycle', () => {
   it('allows clearing the parent', async () => {
      await expect(wouldCreateCycle('c1', null)).resolves.toBe(false)
   })

   it('rejects parenting a category under itself', async () => {
      await expect(wouldCreateCycle('c1', 'c1')).resolves.toBe(true)
   })

   it('allows a move to an unrelated ancestor chain', async () => {
      prismaMock.category.findUnique.mockResolvedValueOnce({ parentId: null })

      await expect(wouldCreateCycle('c1', 'p1')).resolves.toBe(false)
   })

   it('rejects a move under a descendant of the moving category', async () => {
      prismaMock.category.findUnique.mockResolvedValueOnce({ parentId: 'c1' })

      await expect(wouldCreateCycle('c1', 'p1')).resolves.toBe(true)
   })

   it('detects a pre-existing cycle in the ancestor chain', async () => {
      prismaMock.category.findUnique
         .mockResolvedValueOnce({ parentId: 'b' })
         .mockResolvedValueOnce({ parentId: 'a' })

      await expect(wouldCreateCycle('x', 'a')).resolves.toBe(true)
   })

   it('stops at a missing parent row', async () => {
      prismaMock.category.findUnique.mockResolvedValueOnce(null)

      await expect(wouldCreateCycle('c1', 'ghost')).resolves.toBe(false)
   })
})

describe('buildCategoryPaths', () => {
   it('joins the ancestor titles with a separator', () => {
      const paths = buildCategoryPaths([
         { id: 'root', title: 'موبایل', parentId: null },
         { id: 'mid', title: 'لوازم جانبی', parentId: 'root' },
         { id: 'leaf', title: 'کیف', parentId: 'mid' },
      ])

      expect(paths.get('leaf')).toBe('موبایل / لوازم جانبی / کیف')
      expect(paths.get('root')).toBe('موبایل')
   })

   it('tells two same-titled branches apart', () => {
      /* The reason the picker needs paths at all: «لوازم جانبی» exists under
         both parents and a bare title cannot distinguish them. */
      const paths = buildCategoryPaths([
         { id: 'phone', title: 'موبایل', parentId: null },
         { id: 'laptop', title: 'لپ‌تاپ', parentId: null },
         { id: 'a1', title: 'لوازم جانبی', parentId: 'phone' },
         { id: 'a2', title: 'لوازم جانبی', parentId: 'laptop' },
      ])

      expect(paths.get('a1')).toBe('موبایل / لوازم جانبی')
      expect(paths.get('a2')).toBe('لپ‌تاپ / لوازم جانبی')
      expect(paths.get('a1')).not.toBe(paths.get('a2'))
   })

   it('stops at a cycle instead of recursing forever', () => {
      /* The API refuses to create this, but a direct database edit can, and a
         page render must not hang on it. */
      const paths = buildCategoryPaths([
         { id: 'a', title: 'الف', parentId: 'b' },
         { id: 'b', title: 'ب', parentId: 'a' },
      ])

      expect(paths.get('a')).toBeTruthy()
      expect(paths.get('b')).toBeTruthy()
   })

   it('treats a missing parent as a root', () => {
      const paths = buildCategoryPaths([
         { id: 'orphan', title: 'بی‌والد', parentId: 'gone' },
      ])

      expect(paths.get('orphan')).toBe('بی‌والد')
   })
})

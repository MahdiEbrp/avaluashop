import { PATCH as bannerItemPATCH } from '@/app/api/admin/banners/[bannerId]/route'
import { POST as bannersCreatePOST } from '@/app/api/admin/banners/route'
import { PATCH as bannersReorderPATCH } from '@/app/api/admin/banners/reorder/route'
import { PATCH as categoryItemPATCH } from '@/app/api/admin/categories/[categoryId]/route'
import { POST as categoriesCreatePOST } from '@/app/api/admin/categories/route'
import { PATCH as categoriesReorderPATCH } from '@/app/api/admin/categories/reorder/route'
import { POST as productsPOST } from '@/app/api/admin/products/route'

import { ADMIN, call, json, prismaMock, silenceConsole } from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/cache', () => import('../support/cache'))

beforeEach(() => {
   silenceConsole()
})

const badJsonRequest = (url = 'http://localhost/api/test') =>
   new Request(url, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', ...ADMIN },
      body: '{ not json',
   })

describe('/api/admin/banners/reorder', () => {
   it('requires an admin session', async () => {
      const response = await bannersReorderPATCH(
         json({ items: [{ id: 'b1', sortOrder: 0 }] })
      )

      expect(response.status).toBe(403)
   })

   it('rejects an invalid body with 400', async () => {
      const missingSort = await bannersReorderPATCH(
         json({ items: [{ id: 'b1' }] }, ADMIN)
      )
      expect(missingSort.status).toBe(400)

      const empty = await bannersReorderPATCH(json({ items: [] }, ADMIN))
      expect(empty.status).toBe(400)

      const malformed = await bannersReorderPATCH(badJsonRequest())
      expect(malformed.status).toBe(400)
   })

   it('rejects duplicate ids with 400', async () => {
      const response = await bannersReorderPATCH(
         json(
            {
               items: [
                  { id: 'b1', sortOrder: 0 },
                  { id: 'b1', sortOrder: 1 },
               ],
            },
            ADMIN
         )
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toMatchObject({
         message: 'DUPLICATE_BANNER',
      })
   })

   it('answers 404 when a banner is missing', async () => {
      prismaMock.banner.count.mockResolvedValue(1)

      const response = await bannersReorderPATCH(
         json(
            {
               items: [
                  { id: 'b1', sortOrder: 0 },
                  { id: 'b2', sortOrder: 1 },
               ],
            },
            ADMIN
         )
      )

      expect(response.status).toBe(404)
   })

   it('persists the order in one transaction', async () => {
      prismaMock.banner.count.mockResolvedValue(2)
      prismaMock.banner.update.mockResolvedValue({ id: 'b1' })
      prismaMock.banner.update.mockResolvedValue({ id: 'b2' })

      const response = await bannersReorderPATCH(
         json(
            {
               items: [
                  { id: 'b1', sortOrder: 3 },
                  { id: 'b2', sortOrder: 4 },
               ],
            },
            ADMIN
         )
      )

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({ updated: 2 })
      expect(prismaMock.$transaction).toHaveBeenCalledTimes(1)
      expect(prismaMock.banner.update).toHaveBeenCalledWith({
         where: { id: 'b1' },
         data: { sortOrder: 3 },
      })
   })

   it('answers 500 on a database failure', async () => {
      prismaMock.banner.count.mockRejectedValue(new Error('down'))

      const response = await bannersReorderPATCH(
         json({ items: [{ id: 'b1', sortOrder: 0 }] }, ADMIN)
      )

      expect(response.status).toBe(500)
   })
})

const row = (id: string, parentId: string | null = null) => ({ id, parentId })

describe('/api/admin/categories/reorder', () => {

   it('requires an admin session', async () => {
      const response = await categoriesReorderPATCH(
         json({ items: [{ id: 'c1', parentId: null, sortOrder: 0 }] })
      )

      expect(response.status).toBe(403)
   })

   it('rejects an invalid body with 400', async () => {
      const empty = await categoriesReorderPATCH(json({ items: [] }, ADMIN))
      expect(empty.status).toBe(400)

      const malformed = await categoriesReorderPATCH(badJsonRequest())
      expect(malformed.status).toBe(400)

      const badSort = await categoriesReorderPATCH(
         json({ items: [{ id: 'c1', parentId: null, sortOrder: -1 }] }, ADMIN)
      )
      expect(badSort.status).toBe(400)
   })

   it('rejects duplicate ids with 400', async () => {
      prismaMock.category.findMany.mockResolvedValue([row('c1'), row('c2')])

      const response = await categoriesReorderPATCH(
         json(
            {
               items: [
                  { id: 'c1', parentId: null, sortOrder: 0 },
                  { id: 'c1', parentId: null, sortOrder: 1 },
               ],
            },
            ADMIN
         )
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toMatchObject({
         message: 'DUPLICATE_CATEGORY',
      })
   })

   it('answers 404 when an id does not exist', async () => {
      prismaMock.category.findMany.mockResolvedValue([row('c1')])

      const response = await categoriesReorderPATCH(
         json(
            {
               items: [
                  { id: 'c1', parentId: null, sortOrder: 0 },
                  { id: 'ghost', parentId: null, sortOrder: 1 },
               ],
            },
            ADMIN
         )
      )

      expect(response.status).toBe(404)
      await expect(response.json()).resolves.toMatchObject({
         message: 'CATEGORY_NOT_FOUND',
      })
   })

   it('answers 400 when the new parent does not exist', async () => {
      prismaMock.category.findMany.mockResolvedValue([row('c1'), row('c2')])

      const response = await categoriesReorderPATCH(
         json(
            { items: [{ id: 'c1', parentId: 'ghost', sortOrder: 0 }] },
            ADMIN
         )
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toMatchObject({
         message: 'PARENT_NOT_FOUND',
      })
   })

   it('rejects a self-parent move as a cycle', async () => {
      prismaMock.category.findMany.mockResolvedValue([row('c1')])

      const response = await categoriesReorderPATCH(
         json(
            { items: [{ id: 'c1', parentId: 'c1', sortOrder: 0 }] },
            ADMIN
         )
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toMatchObject({
         message: 'CATEGORY_CYCLE',
      })
   })

   it('rejects a two-node cycle', async () => {
      prismaMock.category.findMany.mockResolvedValue([row('a'), row('b')])

      const response = await categoriesReorderPATCH(
         json(
            {
               items: [
                  { id: 'a', parentId: 'b', sortOrder: 0 },
                  { id: 'b', parentId: 'a', sortOrder: 0 },
               ],
            },
            ADMIN
         )
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toMatchObject({
         message: 'CATEGORY_CYCLE',
      })
   })

   it('rejects a move under a descendant that would close a loop', async () => {
      /* c2 already lives under c1; moving c1 under c2 would loop the tree. */
      prismaMock.category.findMany.mockResolvedValue([
         row('c1', null),
         row('c2', 'c1'),
      ])

      const response = await categoriesReorderPATCH(
         json(
            { items: [{ id: 'c1', parentId: 'c2', sortOrder: 0 }] },
            ADMIN
         )
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toMatchObject({
         message: 'CATEGORY_CYCLE',
      })
   })

   it('persists the reparent batch in one transaction', async () => {
      prismaMock.category.findMany.mockResolvedValue([
         row('c1', null),
         row('c2', null),
      ])
      prismaMock.category.update.mockResolvedValue({ id: 'c1' })
      prismaMock.category.update.mockResolvedValue({ id: 'c2' })

      const response = await categoriesReorderPATCH(
         json(
            {
               items: [
                  { id: 'c1', parentId: null, sortOrder: 2 },
                  { id: 'c2', parentId: 'c1', sortOrder: 0 },
               ],
            },
            ADMIN
         )
      )

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({ updated: 2 })
      expect(prismaMock.$transaction).toHaveBeenCalledTimes(1)
      expect(prismaMock.category.update).toHaveBeenCalledWith({
         where: { id: 'c2' },
         data: { parentId: 'c1', sortOrder: 0 },
      })
   })

   it('answers 500 when the read fails', async () => {
      prismaMock.category.findMany.mockRejectedValue(new Error('down'))

      const response = await categoriesReorderPATCH(
         json({ items: [{ id: 'c1', parentId: null, sortOrder: 0 }] }, ADMIN)
      )

      expect(response.status).toBe(500)
      await expect(response.json()).resolves.toMatchObject({
         message: 'CATEGORY_REORDER_FAILED',
      })
   })
})

describe('admin banner routes missing branches', () => {
   it('POST rejects category ids that do not all exist', async () => {
      prismaMock.category.findMany.mockResolvedValue([{ id: 'c1' }])

      const response = await bannersCreatePOST(
         json(
            { label: 'Sale', image: '/s.png', categoryIds: ['c1', 'c2'] },
            ADMIN
         )
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toMatchObject({
         message: 'CATEGORY_NOT_FOUND',
      })
   })

   it('PATCH rejects category ids that do not all exist', async () => {
      prismaMock.banner.findUnique.mockResolvedValue({ id: 'b1' })
      prismaMock.category.findMany.mockResolvedValue([{ id: 'c1' }])

      const response = await bannerItemPATCH(
         json({ categoryIds: ['c1', 'c2'] }, ADMIN),
         call({ bannerId: 'b1' })
      )

      expect(response.status).toBe(400)
   })

   it('PATCH replaces the category links when they all exist', async () => {
      prismaMock.banner.findUnique.mockResolvedValue({ id: 'b1' })
      prismaMock.category.findMany.mockResolvedValue([{ id: 'c1' }])
      prismaMock.banner.update.mockResolvedValue({ id: 'b1' })

      const response = await bannerItemPATCH(
         json({ categoryIds: ['c1'] }, ADMIN),
         call({ bannerId: 'b1' })
      )

      expect(response.status).toBe(200)
      expect(prismaMock.banner.update).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({
               categories: { set: [{ id: 'c1' }] },
            }),
         })
      )
   })
})

describe('admin category routes missing branches', () => {
   it('POST rejects a missing parent with 400', async () => {
      prismaMock.category.findUnique.mockResolvedValue(null)

      const response = await categoriesCreatePOST(
         json({ title: 'Child', parentId: 'ghost' }, ADMIN)
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toMatchObject({
         message: 'PARENT_NOT_FOUND',
      })
   })

   it('POST accepts an existing parent', async () => {
      prismaMock.category.findUnique.mockResolvedValue({ id: 'p1' })
      prismaMock.category.create.mockResolvedValue({ id: 'c9' })

      const response = await categoriesCreatePOST(
         json({ title: 'Child', parentId: 'p1' }, ADMIN)
      )

      expect(response.status).toBe(201)
   })

   it('PATCH rejects a move that would create a cycle', async () => {
      /* Move c1 under p1 while p1 itself descends from c1. */
      prismaMock.category.findUnique.mockResolvedValue({ parentId: 'c1' })

      const response = await categoryItemPATCH(
         json({ parentId: 'p1' }, ADMIN),
         call({ categoryId: 'c1' })
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toMatchObject({
         message: 'CATEGORY_CYCLE',
      })
   })
})

describe('admin product route missing branches', () => {
   const validProduct = {
      title: 'Runner',
      description: 'Lightweight',
      images: ['/runner.png'],
      price: 100,
      discount: 10,
      stock: 5,
      categoryIds: ['c1'],
      brandId: 'br1',
   }

   it('rejects a discount above the price', async () => {
      const response = await productsPOST(
         json({ ...validProduct, discount: 101 }, ADMIN)
      )

      expect(response.status).toBe(400)
   })

   it('creates with the explicit categoryIds list', async () => {
      prismaMock.brand.findUnique.mockResolvedValue({ id: 'br1' })
      prismaMock.category.findMany.mockResolvedValue([{ id: 'c1' }])
      prismaMock.product.create.mockResolvedValue({ id: 'p1' })

      const response = await productsPOST(json(validProduct, ADMIN))

      expect(response.status).toBe(201)
      expect(prismaMock.product.create).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({
               categories: { connect: [{ id: 'c1' }] },
            }),
         })
      )
   })
})

describe('admin banner creation with categories', () => {
   it('connects the categories when they all exist', async () => {
      prismaMock.category.findMany.mockResolvedValue([{ id: 'c1' }, { id: 'c2' }])
      prismaMock.banner.create.mockResolvedValue({ id: 'b9' })

      const response = await bannersCreatePOST(
         json(
            { label: 'Sale', image: '/s.png', categoryIds: ['c1', 'c2'] },
            ADMIN
         )
      )

      expect(response.status).toBe(200)
      expect(prismaMock.banner.create).toHaveBeenCalledWith({
         data: {
            label: 'Sale',
            image: '/s.png',
            categories: { connect: [{ id: 'c1' }, { id: 'c2' }] },
         },
         include: { categories: true },
      })
   })
})

describe('admin banner creation with missing categories', () => {
   it('answers 400 when a category id does not exist', async () => {
      prismaMock.category.findMany.mockResolvedValue([{ id: 'c1' }])

      const response = await bannersCreatePOST(
         json(
            { label: 'Sale', image: '/s.png', categoryIds: ['c1', 'ghost'] },
            ADMIN
         )
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toMatchObject({
         message: 'CATEGORY_NOT_FOUND',
      })
      expect(prismaMock.banner.create).not.toHaveBeenCalled()
   })
})

describe('admin category PATCH with explicit null parent', () => {
   it('moves the category to the root', async () => {
      prismaMock.category.update.mockResolvedValue({ id: 'c1' })

      const response = await categoryItemPATCH(
         json({ parentId: null }, ADMIN),
         call({ categoryId: 'c1' })
      )

      expect(response.status).toBe(200)
      expect(prismaMock.category.update).toHaveBeenCalledWith({
         where: { id: 'c1' },
         data: { parentId: null },
      })
   })
})

describe('admin product creation with the legacy categoryId field', () => {
   const legacyProduct = {
      title: 'Runner',
      description: 'Lightweight',
      images: ['/runner.png'],
      price: 100,
      discount: 10,
      stock: 5,
      categoryId: 'c1',
      brandId: 'br1',
   }

   it('connects the single legacy category', async () => {
      prismaMock.brand.findUnique.mockResolvedValue({ id: 'br1' })
      prismaMock.category.findMany.mockResolvedValue([{ id: 'c1' }])
      prismaMock.product.create.mockResolvedValue({ id: 'p1' })

      const response = await productsPOST(json(legacyProduct, ADMIN))

      expect(response.status).toBe(201)
      expect(prismaMock.category.findMany).toHaveBeenCalledWith({
         where: { id: { in: ['c1'] } },
         select: { id: true },
      })
   })

   it('rejects a product without any category field with 400', async () => {
      const withoutCategory: Record<string, unknown> = { ...legacyProduct }

      delete withoutCategory.categoryId

      const response = await productsPOST(json(withoutCategory, ADMIN))

      expect(response.status).toBe(400)
   })
})

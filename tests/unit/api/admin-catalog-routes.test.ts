import { GET as attributeDetailGET, PATCH as attributeDetailPATCH, DELETE as attributeDetailDELETE } from '@/app/api/admin/attributes/[attributeId]/route'
import { PATCH as optionPATCH, DELETE as optionDELETE } from '@/app/api/admin/attributes/[attributeId]/options/[optionId]/route'
import { POST as optionPOST } from '@/app/api/admin/attributes/[attributeId]/options/route'
import { GET as attributesGET, POST as attributesPOST } from '@/app/api/admin/attributes/route'
import { POST as brandsQuickCreatePOST } from '@/app/api/admin/brands/quick-create/route'
import { GET as categoryAttributesGET, POST as categoryAttributesPOST, DELETE as categoryAttributesDELETE } from '@/app/api/admin/categories/[categoryId]/attributes/route'
import { POST as categoriesQuickCreatePOST } from '@/app/api/admin/categories/quick-create/route'
import { PATCH as variantPATCH, DELETE as variantDELETE } from '@/app/api/admin/products/[productId]/variants/[variantId]/route'
import { GET as variantsGET, POST as variantsPOST } from '@/app/api/admin/products/[productId]/variants/route'

import {
   ADMIN,
   call,
   get,
   json,
   prismaMock,
   silenceConsole,
   statusOf,
} from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/cache', () => import('../support/cache'))

const attrContext = (attributeId = 'attr-1') =>
   call({ attributeId })
const optionContext = (optionId = 'opt-1') =>
   call({ attributeId: 'attr-1', optionId })
const categoryContext = (categoryId = 'cat-1') => call({ categoryId })
const productContext = (productId = 'prod-1') => call({ productId })
const variantContext = (variantId = 'var-1') =>
   call({ productId: 'prod-1', variantId })

beforeEach(() => {
   silenceConsole()
})

/* ------------------------------------------------------------------ */

describe('/api/admin/attributes', () => {
   it('requires an admin session', async () => {
      const listRes = await attributesGET(get())
      const createRes = await attributesPOST(json({ name: 'رنگ', type: 'COLOR' }))
      expect(listRes.status).toBe(401)
      expect(createRes.status).toBe(401)
   })

   it('lists active attributes without caching', async () => {
      prismaMock.attributeDefinition.findMany
         /* One call: no `categoryIds`, so the resolver does not run and does
            not add a second `findMany`. */
         .mockResolvedValue([
            { id: 'attr-1', name: 'اندازه صفحه', categories: [] },
         ])

      const response = await attributesGET(
         get(ADMIN, 'http://localhost/api/admin/attributes')
      )

      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      expect(prismaMock.attributeDefinition.findMany).toHaveBeenLastCalledWith(
         expect.objectContaining({
            where: { isActive: true },
         })
      )
   })

   it('flattens the category titles onto each row', async () => {
      prismaMock.attributeDefinition.findMany.mockResolvedValue([
         {
            id: 'attr-1',
            name: 'اندازه صفحه',
            categories: [
               {
                  categoryId: 'c1',
                  category: { id: 'c1', title: 'گوشی' },
               },
            ],
         },
      ])

      const response = await attributesGET(get(ADMIN))

      /* The client renders one label per row; walking `link.category.title`
         itself would be a nested shape for a single string. */
      expect(await response.json()).toEqual([
         expect.objectContaining({
            categoryLabels: [{ categoryId: 'c1', title: 'گوشی' }],
         }),
      ])
   })

   it('narrows by the attributes effective for the categories', async () => {
      /* `?categoryIds=` is resolved through inheritance, not through a direct
         link: a product in c2 also answers what c1 (its parent) defines. */
      prismaMock.category.findMany.mockResolvedValue([
         { id: 'c1', parentId: null },
         { id: 'c2', parentId: 'c1' },
      ])
      prismaMock.categoryAttribute.findMany.mockResolvedValue([
         {
            categoryId: 'c1',
            attributeId: 'a-inherited',
            isRequired: true,
            sortOrder: 0,
            attribute: {
               id: 'a-inherited',
               name: 'وزن',
               key: 'weight',
               type: 'NUMBER',
               unit: 'گرم',
               isActive: true,
               isGlobal: false,
               isFilterable: true,
               isRequired: true,
               showOnProductPage: true,
               groupId: null,
            },
         },
      ])
      prismaMock.attributeDefinition.findMany
         .mockResolvedValueOnce([])
         .mockResolvedValueOnce([])

      await attributesGET(
         get(
            ADMIN,
            'http://localhost/api/admin/attributes?categoryIds=c2&filterable=true'
         )
      )

      expect(prismaMock.attributeDefinition.findMany).toHaveBeenLastCalledWith(
         expect.objectContaining({
            where: {
               isActive: true,
               isFilterable: true,
               id: { in: ['a-inherited'] },
            },
         })
      )
   })

   it('creates an attribute with derived key, options and links', async () => {
      prismaMock.category.findMany.mockResolvedValue([
         { id: 'c1' },
         { id: 'c2' },
      ])
      prismaMock.attributeDefinition.findMany.mockResolvedValue([{ key: 'rom' }])
      prismaMock.attributeDefinition.create.mockResolvedValue({ id: 'attr-1' })

      const response = await attributesPOST(
         json(
            {
               name: 'RAM',
               type: 'NUMBER',
               unit: 'گیگابایت',
               isFilterable: true,
               categoryIds: ['c1', 'c1', 'c2'],
               options: [{ label: '۸', value: '8' }],
            },
            ADMIN
         )
      )

      expect(response.status).toBe(201)
      expect(prismaMock.attributeDefinition.create).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({
               key: 'ram',
               unit: 'گیگابایت',
               isFilterable: true,
               options: {
                  create: [
                     expect.objectContaining({ value: '8', sortOrder: 0 }),
                  ],
               },
               categories: {
                  create: [
                     { categoryId: 'c1' },
                     { categoryId: 'c2' },
                  ],
               },
            }),
         })
      )
   })

   it('refuses unknown categories and duplicate keys', async () => {
      prismaMock.category.findMany.mockResolvedValue([{ id: 'c1' }])
      const missingCategory = await attributesPOST(
         json(
            { name: 'رنگ', type: 'COLOR', categoryIds: ['c1', 'ghost'] },
            ADMIN
         )
      )
      expect(missingCategory.status).toBe(400)

      prismaMock.category.findMany.mockResolvedValue([])
      prismaMock.attributeDefinition.create.mockRejectedValue({ code: 'P2002' })
      const duplicateKey = await attributesPOST(
         json({ name: 'رنگ', type: 'COLOR' }, ADMIN)
      )
      expect(duplicateKey.status).toBe(409)
   })

   it('rejects malformed bodies with a stable code', async () => {
      const response = await attributesPOST(
         new Request('http://localhost/api/admin/attributes', {
            method: 'POST',
            headers: { 'content-type': 'application/json', ...ADMIN },
            body: '{oops',
         })
      )

      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ message: 'INVALID_ATTRIBUTE' })
   })

   it('500s on database failures', async () => {
      prismaMock.attributeDefinition.findMany.mockRejectedValue(new Error('down'))
      const listRes = await attributesGET(get(ADMIN))
      const createRes = await attributesPOST(
         json({ name: 'رنگ', type: 'TEXT' }, ADMIN)
      )
      expect(listRes.status).toBe(500)
      expect(createRes.status).toBe(500)
   })
})

describe('/api/admin/attributes/:id', () => {
   it('returns one attribute or 404', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValueOnce({ id: 'attr-1' })
      const found = await attributeDetailGET(get(ADMIN), attrContext())
      expect(found.status).toBe(200)

      prismaMock.attributeDefinition.findUnique.mockResolvedValueOnce(null)
      const missing = await attributeDetailGET(get(ADMIN), attrContext())
      expect(missing.status).toBe(404)
   })

   it('PATCH updates sent fields only and relinks categories', async () => {
      prismaMock.attributeDefinition.findUnique
         .mockResolvedValueOnce({ id: 'attr-1', type: 'TEXT' })
         .mockResolvedValueOnce({ id: 'attr-1', type: 'TEXT' })
      prismaMock.category.findMany.mockResolvedValue([{ id: 'c1' }])
      prismaMock.attributeDefinition.update.mockResolvedValue({ id: 'attr-1' })

      const response = await attributeDetailPATCH(
         json({ name: 'جنس بدنه', categoryIds: ['c1'] }, ADMIN),
         attrContext()
      )

      expect(response.status).toBe(200)
      expect(prismaMock.attributeDefinition.update).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({
               name: 'جنس بدنه',
               categories: { deleteMany: {}, create: [{ categoryId: 'c1' }] },
            }),
         })
      )
   })

   it('PATCH moves a definition between sections and the global flag', async () => {
      prismaMock.attributeDefinition.findUnique
         .mockResolvedValueOnce({ id: 'attr-1', type: 'TEXT' })
         .mockResolvedValueOnce({ id: 'attr-1', type: 'TEXT' })
      prismaMock.attributeGroup.findUnique.mockResolvedValue({ id: 'g1' })
      prismaMock.attributeDefinition.update.mockResolvedValue({ id: 'attr-1' })

      const response = await attributeDetailPATCH(
         json({ groupId: 'g1', isGlobal: true }, ADMIN),
         attrContext()
      )

      expect(response.status).toBe(200)
      expect(prismaMock.attributeDefinition.update).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({ groupId: 'g1', isGlobal: true }),
         })
      )
   })

   it('PATCH clears the section with an explicit null', async () => {
      prismaMock.attributeDefinition.findUnique
         .mockResolvedValueOnce({ id: 'attr-1', type: 'TEXT' })
         .mockResolvedValueOnce({ id: 'attr-1', type: 'TEXT' })
      prismaMock.attributeDefinition.update.mockResolvedValue({ id: 'attr-1' })

      await attributeDetailPATCH(json({ groupId: null }, ADMIN), attrContext())

      /* `null` is an instruction («سایر مشخصات»), `undefined` is «leave it»:
         the check is against undefined precisely so this works. */
      expect(prismaMock.attributeDefinition.update).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({ groupId: null }),
         })
      )
   })

   it('PATCH answers 422 for a section that does not exist', async () => {
      prismaMock.attributeDefinition.findUnique
         .mockResolvedValueOnce({ id: 'attr-1', type: 'TEXT' })
         .mockResolvedValueOnce({ id: 'attr-1', type: 'TEXT' })
      prismaMock.attributeGroup.findUnique.mockResolvedValue(null)

      const response = await attributeDetailPATCH(
         json({ groupId: 'ghost' }, ADMIN),
         attrContext()
      )

      expect(response.status).toBe(422)
      expect(prismaMock.attributeDefinition.update).not.toHaveBeenCalled()
   })

   it('PATCH refuses retype while values exist', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue({
         id: 'attr-1',
         type: 'TEXT',
      })
      prismaMock.productAttributeValue.count.mockResolvedValue(2)

      const response = await attributeDetailPATCH(
         json({ type: 'NUMBER' }, ADMIN),
         attrContext()
      )

      expect(response.status).toBe(409)
      expect(await response.json()).toEqual({ message: 'ATTRIBUTE_TYPE_IN_USE' })
   })

   it('PATCH allows retype when no values exist yet', async () => {
      prismaMock.attributeDefinition.findUnique
         .mockResolvedValueOnce({ id: 'attr-1', type: 'TEXT' })
         .mockResolvedValueOnce({ id: 'attr-1', type: 'TEXT' })
      prismaMock.productAttributeValue.count.mockResolvedValue(0)
      prismaMock.attributeDefinition.update.mockResolvedValue({ id: 'attr-1' })

      const response = await attributeDetailPATCH(
         json({ type: 'NUMBER' }, ADMIN),
         attrContext()
      )
      expect(response.status).toBe(200)
   })

   it('PATCH 404s for unknown attributes and P2025 races', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue(null)
      const unknown = await attributeDetailPATCH(
         json({ name: 'رنگ' }, ADMIN),
         attrContext()
      )
      expect(unknown.status).toBe(404)

      prismaMock.attributeDefinition.findUnique
         .mockResolvedValueOnce({ id: 'attr-1', type: 'TEXT' })
         .mockResolvedValueOnce({ id: 'attr-1', type: 'TEXT' })
      prismaMock.attributeDefinition.update.mockRejectedValue({ code: 'P2025' })
      const race = await attributeDetailPATCH(
         json({ name: 'رنگ' }, ADMIN),
         attrContext()
      )
      expect(race.status).toBe(404)
   })

   it('DELETE soft-retires used attributes and hard-deletes unused ones', async () => {
      prismaMock.productAttributeValue.count.mockResolvedValueOnce(3)
      prismaMock.attributeDefinition.update.mockResolvedValue({
         id: 'attr-1',
         isActive: false,
      })
      const archived = await attributeDetailDELETE(get(ADMIN), attrContext())
      expect(archived.status).toBe(200)
      expect(await archived.json()).toEqual({
         id: 'attr-1',
         isActive: false,
         archived: true,
      })

      prismaMock.productAttributeValue.count.mockResolvedValueOnce(0)
      const deleted = await attributeDetailDELETE(get(ADMIN), attrContext())
      expect(deleted.status).toBe(200)
      expect(await deleted.json()).toEqual({ deleted: true })
      expect(prismaMock.attributeDefinition.delete).toHaveBeenCalledWith({
         where: { id: 'attr-1' },
      })
   })

   it('DELETE 404s on P2025', async () => {
      prismaMock.productAttributeValue.count.mockResolvedValue(0)
      prismaMock.attributeDefinition.delete.mockRejectedValue({ code: 'P2025' })
      const response = await attributeDetailDELETE(get(ADMIN), attrContext())
      expect(response.status).toBe(404)
   })
})

describe('/api/admin/attributes/:id/options', () => {
   it('POST creates an option with the next sort order', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue({
         id: 'attr-1',
         type: 'COLOR',
         isActive: true,
      })
      prismaMock.attributeOption.findUnique.mockResolvedValue(null)
      prismaMock.attributeOption.count.mockResolvedValue(2)
      prismaMock.attributeOption.create.mockResolvedValue({ id: 'opt-3' })

      const response = await optionPOST(
         json({ label: 'مشکی', value: 'مشکی', colorCode: '#000000' }, ADMIN),
         attrContext()
      )

      expect(response.status).toBe(201)
      expect(prismaMock.attributeOption.create).toHaveBeenCalledWith({
         data: expect.objectContaining({
            definitionId: 'attr-1',
            value: 'مشکی',
            colorCode: '#000000',
            sortOrder: 2,
         }),
      })
   })

   it('POST returns the existing option instead of duplicating', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue({
         id: 'attr-1',
         type: 'COLOR',
         isActive: true,
      })
      prismaMock.attributeOption.findUnique.mockResolvedValue({ id: 'opt-1' })

      const response = await optionPOST(
         json({ label: 'مشکی', value: 'مشکی' }, ADMIN),
         attrContext()
      )

      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ id: 'opt-1' })
      expect(prismaMock.attributeOption.create).not.toHaveBeenCalled()
   })

   it('POST 404s for missing definitions and 409s on races', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue(null)
      const missing = await optionPOST(
         json({ label: 'a', value: 'a' }, ADMIN),
         attrContext()
      )
      expect(missing.status).toBe(404)

      prismaMock.attributeDefinition.findUnique.mockResolvedValue({
         id: 'attr-1',
         type: 'COLOR',
         isActive: true,
      })
      prismaMock.attributeOption.findUnique.mockResolvedValue(null)
      prismaMock.attributeOption.create.mockRejectedValue({ code: 'P2002' })
      const race = await optionPOST(
         json({ label: 'a', value: 'a' }, ADMIN),
         attrContext()
      )
      expect(race.status).toBe(409)
   })

   it('PATCH renames the label and optional color code', async () => {
      prismaMock.attributeOption.findFirst.mockResolvedValue({ id: 'opt-1' })
      prismaMock.attributeOption.update.mockResolvedValue({ id: 'opt-1' })

      const response = await optionPATCH(
         json({ label: 'سفید صدفی', value: 'سفید' }, ADMIN),
         optionContext()
      )

      expect(response.status).toBe(200)
      expect(prismaMock.attributeOption.update).toHaveBeenCalledWith({
         where: { id: 'opt-1' },
         data: expect.not.objectContaining({ colorCode: expect.anything() }),
      })
   })

   it('PATCH/DELETE 404 when the option is not part of the attribute', async () => {
      prismaMock.attributeOption.findFirst.mockResolvedValue(null)
      const patched = await optionPATCH(
         json({ label: 'x', value: 'x' }, ADMIN),
         optionContext()
      )
      expect(patched.status).toBe(404)
      const removed = await optionDELETE(get(ADMIN), optionContext())
      expect(removed.status).toBe(404)
   })

   it('DELETE refuses while products use the option', async () => {
      prismaMock.attributeOption.findFirst.mockResolvedValue({ id: 'opt-1' })
      prismaMock.productAttributeValue.count.mockResolvedValue(1)

      const response = await optionDELETE(get(ADMIN), optionContext())

      expect(response.status).toBe(409)
      expect(await response.json()).toEqual({ message: 'OPTION_IN_USE' })
   })

   it('DELETE removes an unused option', async () => {
      prismaMock.attributeOption.findFirst.mockResolvedValue({ id: 'opt-1' })
      prismaMock.productAttributeValue.count.mockResolvedValue(0)

      const response = await optionDELETE(get(ADMIN), optionContext())

      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ deleted: true })
   })
})

describe('/api/admin/brands/quick-create', () => {
   it('finds an existing brand case-insensitively without creating', async () => {
      prismaMock.brand.findFirst.mockResolvedValue({ id: 'brand-1', title: 'Apple' })

      const response = await brandsQuickCreatePOST(
         json({ title: 'apple' }, ADMIN)
      )

      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({
         id: 'brand-1',
         title: 'Apple',
         created: false,
      })
      expect(prismaMock.brand.create).not.toHaveBeenCalled()
   })

   it('creates a new brand and flags created=true', async () => {
      prismaMock.brand.findFirst.mockResolvedValue(null)
      prismaMock.brand.create.mockResolvedValue({ id: 'brand-2', title: 'سامسونگ' })

      const response = await brandsQuickCreatePOST(
         json({ title: 'سامسونگ', description: ' الکترونیک ' }, ADMIN)
      )

      expect(response.status).toBe(201)
      expect(await response.json()).toMatchObject({ created: true })
      expect(prismaMock.brand.create).toHaveBeenCalledWith({
         data: expect.objectContaining({
            title: 'سامسونگ',
            description: 'الکترونیک',
         }),
      })
   })

   it('recovers from a concurrent duplicate by re-reading the winner', async () => {
      prismaMock.brand.findFirst
         .mockResolvedValueOnce(null)
         .mockResolvedValueOnce({ id: 'brand-2', title: 'سامسونگ' })
      prismaMock.brand.create.mockRejectedValue({ code: 'P2002' })

      const response = await brandsQuickCreatePOST(
         json({ title: 'سامسونگ' }, ADMIN)
      )

      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({
         id: 'brand-2',
         title: 'سامسونگ',
         created: false,
      })
   })

   it('validates input and requires auth', async () => {
      const anonymous = await brandsQuickCreatePOST(json({ title: 'a' }))
      const tooShort = await brandsQuickCreatePOST(json({ title: 'a' }, ADMIN))
      const tooLong = await brandsQuickCreatePOST(
         json({ title: 'x'.repeat(101) }, ADMIN)
      )
      expect(anonymous.status).toBe(401)
      expect(tooShort.status).toBe(400)
      expect(tooLong.status).toBe(400)
   })
})

describe('/api/admin/categories/quick-create', () => {
   it('finds an existing category without creating', async () => {
      prismaMock.category.findFirst.mockResolvedValue({ id: 'cat-1', title: 'موبایل' })

      const response = await categoriesQuickCreatePOST(
         json({ title: 'موبایل' }, ADMIN)
      )

      expect(response.status).toBe(200)
      expect(await response.json()).toMatchObject({ created: false })
      expect(prismaMock.category.create).not.toHaveBeenCalled()
   })

   it('creates a subcategory under an existing parent', async () => {
      prismaMock.category.findFirst.mockResolvedValue(null)
      prismaMock.category.findUnique.mockResolvedValue({ id: 'parent-1' })
      prismaMock.category.count.mockResolvedValue(4)
      prismaMock.category.create.mockResolvedValue({ id: 'cat-2', title: 'گوشی' })

      const response = await categoriesQuickCreatePOST(
         json({ title: 'گوشی', parentId: 'parent-1' }, ADMIN)
      )

      expect(response.status).toBe(201)
      expect(prismaMock.category.create).toHaveBeenCalledWith({
         data: expect.objectContaining({
            title: 'گوشی',
            parentId: 'parent-1',
            sortOrder: 4,
            isActive: true,
         }),
      })
   })

   it('400s when the parent does not exist', async () => {
      prismaMock.category.findFirst.mockResolvedValue(null)
      prismaMock.category.findUnique.mockResolvedValue(null)

      const response = await categoriesQuickCreatePOST(
         json({ title: 'گوشی', parentId: 'ghost' }, ADMIN)
      )

      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ message: 'PARENT_NOT_FOUND' })
   })
})

describe('/api/admin/categories/:id/attributes', () => {
   it('GET lists linked attributes with their link-required flag', async () => {
      prismaMock.categoryAttribute.findMany.mockResolvedValue([
         {
            isRequired: true,
            attribute: { id: 'attr-1', name: 'رنگ' },
         },
      ])

      const response = await categoryAttributesGET(
         get(ADMIN, 'http://localhost/api/admin/categories/cat-1/attributes'),
         categoryContext()
      )

      expect(response.status).toBe(200)
      expect(await response.json()).toEqual([
         { id: 'attr-1', name: 'رنگ', linkRequired: true },
      ])
   })

   it('POST links an attribute once', async () => {
      prismaMock.category.findUnique.mockResolvedValue({ id: 'cat-1' })
      prismaMock.attributeDefinition.findUnique.mockResolvedValue({ id: 'attr-1' })
      prismaMock.categoryAttribute.findUnique.mockResolvedValue(null)
      prismaMock.categoryAttribute.create.mockResolvedValue({ id: 'link-1' })

      const response = await categoryAttributesPOST(
         json({ attributeId: 'attr-1', isRequired: true }, ADMIN),
         categoryContext()
      )

      expect(response.status).toBe(201)
      expect(prismaMock.categoryAttribute.create).toHaveBeenCalledWith({
         data: {
            categoryId: 'cat-1',
            attributeId: 'attr-1',
            isRequired: true,
            sortOrder: 0,
         },
      })
   })

   it('POST 404s on missing sides and 409s on duplicates', async () => {
      prismaMock.category.findUnique.mockResolvedValue(null)
      const missing = await categoryAttributesPOST(
         json({ attributeId: 'attr-1' }, ADMIN),
         categoryContext()
      )
      expect(missing.status).toBe(404)

      prismaMock.category.findUnique.mockResolvedValue({ id: 'cat-1' })
      prismaMock.attributeDefinition.findUnique.mockResolvedValue({ id: 'attr-1' })
      prismaMock.categoryAttribute.findUnique.mockResolvedValue({ categoryId: 'cat-1' })
      const duplicate = await categoryAttributesPOST(
         json({ attributeId: 'attr-1' }, ADMIN),
         categoryContext()
      )
      expect(duplicate.status).toBe(409)
   })

   it('DELETE unlinks via the query string', async () => {
      const request = new Request(
         'http://localhost/api/admin/categories/cat-1/attributes?attributeId=attr-1',
         { method: 'DELETE', headers: ADMIN }
      )

      const response = await categoryAttributesDELETE(request, categoryContext())

      expect(response.status).toBe(200)
      expect(prismaMock.categoryAttribute.deleteMany).toHaveBeenCalledWith({
         where: { categoryId: 'cat-1', attributeId: 'attr-1' },
      })
   })

   it('DELETE 400s without attributeId', async () => {
      const response = await categoryAttributesDELETE(
         get(ADMIN, 'http://localhost/api/admin/categories/cat-1/attributes'),
         categoryContext()
      )

      expect(response.status).toBe(400)
   })
})

describe('/api/admin/products/:id/variants', () => {
   it('GET returns the variant matrix of a product', async () => {
      prismaMock.product.findUnique.mockResolvedValue({ id: 'prod-1', options: [] })

      const response = await variantsGET(get(ADMIN), productContext())

      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('private, no-store')
   })

   it('GET 404s for unknown products', async () => {
      prismaMock.product.findUnique.mockResolvedValue(null)
      expect(await statusOf(variantsGET(get(ADMIN), productContext()))).toBe(404)
   })

   it('POST requires options before variants', async () => {
      prismaMock.product.findUnique.mockResolvedValue({ id: 'prod-1' })
      prismaMock.productOption.findMany.mockResolvedValue([])

      const response = await variantsPOST(
         json({ variants: [{ values: ['مشکی'] }] }, ADMIN),
         productContext()
      )

      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ message: 'NO_OPTIONS_DEFINED' })
   })

   it('POST 404s for an unknown product', async () => {
      prismaMock.product.findUnique.mockResolvedValue(null)

      const response = await variantsPOST(
         json({ variants: [] }, ADMIN),
         productContext()
      )

      expect(response.status).toBe(404)
      expect(await response.json()).toEqual({ message: 'PRODUCT_NOT_FOUND' })
   })

   it('POST syncs inside a transaction and returns the fresh matrix', async () => {
      const option = {
         id: 'opt-1',
         title: 'رنگ',
         sortOrder: 0,
         values: [{ id: 'val-1', value: 'مشکی', colorCode: null, sortOrder: 0 }],
      }
      prismaMock.product.findUnique.mockResolvedValue({ id: 'prod-1' })
      prismaMock.productOption.findMany.mockResolvedValue([option])

      const response = await variantsPOST(
         json(
            {
               variants: [
                  {
                     values: ['مشکی'],
                     sku: 'SKU-1',
                     price: 9_000_000,
                     stock: 3,
                  },
               ],
            },
            ADMIN
         ),
         productContext()
      )

      expect(response.status).toBe(201)
      expect(prismaMock.$transaction).toHaveBeenCalled()
      expect(prismaMock.productVariant.create).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({
               productId: 'prod-1',
               sku: 'SKU-1',
               stock: 3,
            }),
         })
      )
   })

   it('POST maps sync conflicts to 409 and shape errors to 400', async () => {
      const option = {
         id: 'opt-1',
         title: 'رنگ',
         sortOrder: 0,
         values: [{ id: 'val-1', value: 'مشکی', colorCode: null, sortOrder: 0 }],
      }
      prismaMock.product.findUnique.mockResolvedValue({ id: 'prod-1' })
      prismaMock.productOption.findMany.mockResolvedValue([option])

      /* Duplicate SKU → conflict. */
      const duplicate = await variantsPOST(
         json(
            {
               variants: [
                  { values: ['مشکی'], sku: 'same' },
                  { values: ['مشکی'], sku: 'same' },
               ],
            },
            ADMIN
         ),
         productContext()
      )
      expect(duplicate.status).toBe(409)
      expect(await duplicate.json()).toEqual({ message: 'DUPLICATE_SKU' })

      /* Unknown value string → bad request. */
      prismaMock.productVariant.findMany.mockResolvedValue([])
      const unknownValue = await variantsPOST(
         json({ variants: [{ values: ['قرمز'] }] }, ADMIN),
         productContext()
      )
      expect(unknownValue.status).toBe(400)
      expect(await unknownValue.json()).toEqual({
         message: 'VARIANT_VALUE_NOT_FOUND',
      })
   })

   it('POST rejects malformed bodies and needs auth', async () => {
      const malformed = await variantsPOST(
         json({ variants: 'nope' }, ADMIN),
         productContext()
      )
      expect(malformed.status).toBe(400)
      const anonymous = await variantsPOST(
         json({ variants: [] }),
         productContext()
      )
      expect(anonymous.status).toBe(401)
   })
})

describe('/api/admin/products/:id/variants/:variantId', () => {
   it('PATCH edits sent fields only', async () => {
      prismaMock.productVariant.findFirst.mockResolvedValue({
         id: 'var-1',
         price: 10_000_000,
         discount: 0,
         product: { price: 1000 },
      })
      prismaMock.productVariant.update.mockResolvedValue({ id: 'var-1' })

      const response = await variantPATCH(
         json({ stock: 5, isAvailable: false }, ADMIN),
         variantContext()
      )

      expect(response.status).toBe(200)
      expect(prismaMock.productVariant.update).toHaveBeenCalledWith(
         expect.objectContaining({
            where: { id: 'var-1' },
            data: { stock: 5, isAvailable: false },
         })
      )
   })

   it('PATCH writes price, discount and image when they are sent', async () => {
      prismaMock.productVariant.findFirst.mockResolvedValue({
         id: 'var-1',
         price: null,
         discount: null,
         product: { price: 1000 },
      })
      prismaMock.productVariant.update.mockResolvedValue({ id: 'var-1' })

      const response = await variantPATCH(
         json(
            {
               price: 9_000_000,
               discount: 1_000_000,
               image: '/v1.png',
            },
            ADMIN
         ),
         variantContext()
      )

      expect(response.status).toBe(200)
      expect(prismaMock.productVariant.update).toHaveBeenCalledWith(
         expect.objectContaining({
            data: {
               price: 9_000_000,
               discount: 1_000_000,
               image: '/v1.png',
            },
         })
      )
   })

   it('PATCH refuses a discount above the (effective) price', async () => {
      prismaMock.productVariant.findFirst.mockResolvedValue({
         id: 'var-1',
         price: 100,
         discount: null,
         product: { price: 1000 },
      })

      const response = await variantPATCH(
         json({ discount: 500 }, ADMIN),
         variantContext()
      )

      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ message: 'DISCOUNT_EXCEEDS_PRICE' })
      expect(prismaMock.productVariant.update).not.toHaveBeenCalled()
   })

   it('PATCH judges an inherited variant discount against the PRODUCT price', async () => {
      /*
       * `price: null` means "inherit the product's price", not "no price". The
       * old check bailed out whenever the variant's own price was NULL, so a
       * discount of 500 on a product priced 100 was accepted here and only
       * surfaced as a nonsense sale (silently clamped by the read path). The
       * DB CHECK added in prisma/sql/2026-12-05 rejects the row now; this is
       * the 400 that stops it before the insert.
       */
      prismaMock.productVariant.findFirst.mockResolvedValue({
         id: 'var-1',
         price: null,
         discount: null,
         product: { price: 100 },
      })

      const response = await variantPATCH(
         json({ discount: 500 }, ADMIN),
         variantContext()
      )

      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ message: 'DISCOUNT_EXCEEDS_PRICE' })
      expect(prismaMock.productVariant.update).not.toHaveBeenCalled()
   })

   it('PATCH accepts an inherited variant discount that fits the product price', async () => {
      prismaMock.productVariant.findFirst.mockResolvedValue({
         id: 'var-1',
         price: null,
         discount: null,
         product: { price: 1000 },
      })
      prismaMock.productVariant.update.mockResolvedValue({ id: 'var-1' })

      const response = await variantPATCH(
         json({ discount: 250 }, ADMIN),
         variantContext()
      )

      expect(response.status).toBe(200)
   })

   it('PATCH 404s for foreign or missing variants and SKU races', async () => {
      prismaMock.productVariant.findFirst.mockResolvedValue(null)
      const unknown = await variantPATCH(json({ stock: 1 }, ADMIN), variantContext())
      expect(unknown.status).toBe(404)

      prismaMock.productVariant.findFirst.mockResolvedValue({
         id: 'var-1',
         price: null,
         discount: null,
         product: { price: 1000 },
      })
      prismaMock.productVariant.update.mockRejectedValue({ code: 'P2002' })
      const race = await variantPATCH(json({ sku: 'dup' }, ADMIN), variantContext())
      expect(race.status).toBe(409)
   })

   it('PATCH needs at least one field and auth', async () => {
      const empty = await variantPATCH(json({}, ADMIN), variantContext())
      const anonymous = await variantPATCH(
         json({ stock: 1 }),
         variantContext()
      )
      expect(empty.status).toBe(400)
      expect(anonymous.status).toBe(401)
   })

   it('DELETE refuses while orders reference the variant', async () => {
      prismaMock.productVariant.findFirst.mockResolvedValue({ id: 'var-1' })
      prismaMock.orderItem.count.mockResolvedValue(2)

      const response = await variantDELETE(get(ADMIN), variantContext())

      expect(response.status).toBe(409)
      expect(await response.json()).toEqual({
         message: 'VARIANT_REFERENCED_BY_ORDERS',
      })
      expect(prismaMock.productVariant.delete).not.toHaveBeenCalled()
   })

   it('DELETE removes an unreferenced variant and 404s otherwise', async () => {
      prismaMock.productVariant.findFirst.mockResolvedValueOnce({ id: 'var-1' })
      prismaMock.orderItem.count.mockResolvedValueOnce(0)
      const deleted = await variantDELETE(get(ADMIN), variantContext())
      expect(deleted.status).toBe(200)
      expect(await deleted.json()).toEqual({ deleted: true })

      prismaMock.productVariant.findFirst.mockResolvedValue(null)
      const missing = await variantDELETE(get(ADMIN), variantContext())
      expect(missing.status).toBe(404)
   })

   it('DELETE 500s on database failures', async () => {
      prismaMock.productVariant.findFirst.mockRejectedValue(new Error('down'))
      const response = await variantDELETE(get(ADMIN), variantContext())
      expect(response.status).toBe(500)
   })
})
/* ------------------------------------------------------------------ *
 * Guard, validation and failure paths — every exported handler must
 * answer 401/400/500 with a stable code instead of throwing.
 * ------------------------------------------------------------------ */

describe('admin catalog routes — guards and failures', () => {
   const emptyAttr = call({ attributeId: '' })
   const emptyPair = call({ attributeId: '', optionId: '' })
   const emptyOption = call({ attributeId: 'attr-1', optionId: '' })
   const emptyCategory = call({ categoryId: '' })

   it('attributes: rejects over-long categoryIds with INVALID_QUERY', async () => {
      const response = await attributesGET(
         get(
            ADMIN,
            `http://localhost/api/admin/attributes?categoryIds=${'a'.repeat(2001)}`
         )
      )

      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ message: 'INVALID_QUERY' })
   })

   it('attributes: stores null unit and default flags for a plain NUMBER', async () => {
      prismaMock.attributeDefinition.findMany.mockResolvedValue([])
      prismaMock.attributeDefinition.create.mockResolvedValue({ id: 'attr-2' })

      const response = await attributesPOST(
         json({ name: 'وزن', type: 'NUMBER' }, ADMIN)
      )

      expect(response.status).toBe(201)
      const call0 = prismaMock.attributeDefinition.create.mock.calls[0][0] as {
         data: Record<string, unknown>
      }
      expect(call0.data.unit).toBeNull()
      expect(call0.data.isFilterable).toBe(false)
      expect(call0.data.isRequired).toBe(false)
      expect(call0.data.showOnProductPage).toBe(true)
      expect(call0.data).not.toHaveProperty('options')
      expect(call0.data).not.toHaveProperty('categories')
   })

   it.each([
      ['GET', () => attributeDetailGET(get(), emptyAttr)],
      ['PATCH', () => attributeDetailPATCH(json({ name: 'رنگ' }), emptyAttr)],
      ['DELETE', () => attributeDetailDELETE(get(), emptyAttr)],
   ])('%s requires an admin session', async (_label, invoke) => {
      const response = await invoke()
      expect(response.status).toBe(401)
   })

   it.each([
      ['GET', () => attributeDetailGET(get(ADMIN), emptyAttr)],
      ['PATCH', () => attributeDetailPATCH(json({ name: 'رنگ' }, ADMIN), emptyAttr)],
      ['DELETE', () => attributeDetailDELETE(get(ADMIN), emptyAttr)],
   ])('%s 400s without an attribute id', async (_label, invoke) => {
      const response = await invoke()
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ message: 'ATTRIBUTE_ID_REQUIRED' })
   })

   it('attribute GET 500s when the database fails', async () => {
      prismaMock.attributeDefinition.findUnique.mockRejectedValue(new Error('down'))
      const response = await attributeDetailGET(get(ADMIN), attrContext())
      expect(response.status).toBe(500)
   })

   it('attribute PATCH writes every optional flag it receives', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue({
         id: 'attr-1',
         type: 'NUMBER',
      })
      prismaMock.attributeDefinition.update.mockResolvedValue({ id: 'attr-1' })

      const response = await attributeDetailPATCH(
         json(
            {
               unit: 'کیلوگرم',
               isFilterable: true,
               isRequired: true,
               showOnProductPage: false,
            },
            ADMIN
         ),
         attrContext()
      )

      expect(response.status).toBe(200)
      expect(prismaMock.attributeDefinition.update).toHaveBeenCalledWith(
         expect.objectContaining({
            data: {
               unit: 'کیلوگرم',
               isFilterable: true,
               isRequired: true,
               showOnProductPage: false,
            },
         })
      )
   })

   it('attribute PATCH 400s when a category does not exist', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue({
         id: 'attr-1',
         type: 'TEXT',
      })
      prismaMock.category.findMany.mockResolvedValue([{ id: 'c1' }])

      const response = await attributeDetailPATCH(
         json({ categoryIds: ['c1', 'ghost'] }, ADMIN),
         attrContext()
      )

      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ message: 'CATEGORY_NOT_FOUND' })
   })

   it('attribute PATCH 400s on empty bodies and 500s on failures', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue({
         id: 'attr-1',
         type: 'TEXT',
      })
      const empty = await attributeDetailPATCH(json({}, ADMIN), attrContext())
      expect(empty.status).toBe(400)
      expect(await empty.json()).toEqual({ message: 'INVALID_ATTRIBUTE' })

      prismaMock.attributeDefinition.findUnique.mockRejectedValue(new Error('down'))
      const down = await attributeDetailPATCH(
         json({ name: 'رنگ' }, ADMIN),
         attrContext()
      )
      expect(down.status).toBe(500)
   })

   it('attribute PATCH survives a row disappearing mid-request', async () => {
      /* Existence check sees the row; the type check no longer does. */
      prismaMock.attributeDefinition.findUnique
         .mockResolvedValueOnce({ id: 'attr-1', type: 'TEXT' })
         .mockResolvedValueOnce(null)
      prismaMock.attributeDefinition.update.mockResolvedValue({ id: 'attr-1' })

      const response = await attributeDetailPATCH(
         json({ type: 'NUMBER' }, ADMIN),
         attrContext()
      )
      expect(response.status).toBe(200)
   })

   it('attribute DELETE 500s on generic failures', async () => {
      prismaMock.productAttributeValue.count.mockRejectedValue(new Error('down'))
      const response = await attributeDetailDELETE(get(ADMIN), attrContext())
      expect(response.status).toBe(500)
   })

   it.each([
      ['POST', () => optionPOST(json({ label: 'a', value: 'a' }), emptyAttr)],
      ['PATCH', () => optionPATCH(json({ label: 'a', value: 'a' }), emptyPair)],
      ['DELETE', () => optionDELETE(get(), emptyPair)],
   ])('option %s requires an admin session', async (_label, invoke) => {
      const response = await invoke()
      expect(response.status).toBe(401)
   })

   it.each([
      ['POST', () => optionPOST(json({ label: 'a', value: 'a' }, ADMIN), emptyAttr)],
      ['PATCH', () => optionPATCH(json({ label: 'a', value: 'a' }, ADMIN), emptyOption)],
      ['DELETE', () => optionDELETE(get(ADMIN), emptyOption)],
   ])('option %s 400s without ids', async (_label, invoke) => {
      const response = await invoke()
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ message: 'ATTRIBUTE_ID_REQUIRED' })
   })

   it('option POST 400s malformed values and 500s on failures', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue({
         id: 'attr-1',
         type: 'COLOR',
         isActive: true,
      })
      const malformed = await optionPOST(json({ label: 'فقط لیبل' }, ADMIN), attrContext())
      expect(malformed.status).toBe(400)
      expect(await malformed.json()).toEqual({ message: 'INVALID_OPTION' })

      prismaMock.attributeDefinition.findUnique.mockRejectedValue(new Error('down'))
      const down = await optionPOST(json({ label: 'a', value: 'a' }, ADMIN), attrContext())
      expect(down.status).toBe(500)
   })

   it('option PATCH 400s malformed input and 500s on failures', async () => {
      prismaMock.attributeOption.findFirst.mockResolvedValue({ id: 'opt-1' })
      prismaMock.attributeOption.update.mockResolvedValue({ id: 'opt-1' })
      const withColor = await optionPATCH(
         json({ label: 'مشکی', value: 'مشکی', colorCode: '#123abc' }, ADMIN),
         optionContext()
      )
      expect(withColor.status).toBe(200)
      expect(prismaMock.attributeOption.update).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({ colorCode: '#123abc' }),
         })
      )

      const malformed = await optionPATCH(json({ label: '' }, ADMIN), optionContext())
      expect(malformed.status).toBe(400)

      prismaMock.attributeOption.findFirst.mockRejectedValue(new Error('down'))
      const down = await optionPATCH(
         json({ label: 'a', value: 'a' }, ADMIN),
         optionContext()
      )
      expect(down.status).toBe(500)
   })

   it('option DELETE 500s on failures', async () => {
      prismaMock.attributeOption.findFirst.mockRejectedValue(new Error('down'))
      const response = await optionDELETE(get(ADMIN), optionContext())
      expect(response.status).toBe(500)
   })

   it('brand quick-create 500s and invalid bodies never reach the race handler', async () => {
      prismaMock.brand.findFirst.mockRejectedValue(new Error('down'))
      const down = await brandsQuickCreatePOST(json({ title: 'سامسونگ' }, ADMIN))
      expect(down.status).toBe(500)

      /* A body that fails before the title is known must not enter the
         P2002 re-read path (title is still empty). */
      const brokenBody = new Request('http://localhost/api/admin/brands/quick-create', {
         method: 'POST',
         headers: { 'content-type': 'application/json', ...ADMIN },
         body: new ReadableStream({
            start(controller) {
               controller.error(new Error('stream down'))
            },
         }),
         // @ts-expect-error — duplex is required by the fetch spec for streams.
         duplex: 'half',
      })
      const broken = await brandsQuickCreatePOST(brokenBody)
      expect(broken.status).toBe(500)
      expect(await broken.json()).toEqual({ message: 'BRAND_CREATE_FAILED' })
   })

   it('brand quick-create falls through to 500 when the race winner vanished', async () => {
      prismaMock.brand.findFirst
         .mockRejectedValueOnce({ code: 'P2002' })
         .mockResolvedValueOnce(null)

      const response = await brandsQuickCreatePOST(
         json({ title: 'سامسونگ' }, ADMIN)
      )

      expect(response.status).toBe(500)
      expect(await response.json()).toEqual({ message: 'BRAND_CREATE_FAILED' })
   })

   it('category quick-create requires auth, validates and 500s', async () => {
      const anonymous = await categoriesQuickCreatePOST(json({ title: 'موبایل' }))
      expect(anonymous.status).toBe(401)

      const malformed = await categoriesQuickCreatePOST(json({ title: 'x' }, ADMIN))
      expect(malformed.status).toBe(400)
      expect(await malformed.json()).toEqual({ message: 'INVALID_CATEGORY' })

      prismaMock.category.findFirst.mockResolvedValue(null)
      prismaMock.category.count.mockResolvedValue(0)
      prismaMock.category.create.mockResolvedValue({ id: 'cat-3', title: 'لپ‌تاپ' })
      const created = await categoriesQuickCreatePOST(
         json({ title: 'لپ‌تاپ' }, ADMIN)
      )
      expect(created.status).toBe(201)
      const call0 = prismaMock.category.create.mock.calls[0][0] as {
         data: Record<string, unknown>
      }
      expect(call0.data.parentId).toBeNull()
      expect(call0.data.description).toBeNull()
      expect(call0.data.image).toBeNull()

      prismaMock.category.create.mockRejectedValue(new Error('down'))
      const down = await categoriesQuickCreatePOST(
         json({ title: 'لپ‌تاپ' }, ADMIN)
      )
      expect(down.status).toBe(500)
      expect(await down.json()).toEqual({ message: 'CATEGORY_CREATE_FAILED' })
   })

   it.each([
      ['GET', () => categoryAttributesGET(get(), emptyCategory)],
      ['POST', () => categoryAttributesPOST(json({ attributeId: 'a' }), emptyCategory)],
   ])('category attributes %s requires an admin session', async (_label, invoke) => {
      const response = await invoke()
      expect(response.status).toBe(401)
   })

   it.each([
      ['GET', () => categoryAttributesGET(get(ADMIN), emptyCategory)],
      ['POST', () => categoryAttributesPOST(json({ attributeId: 'a' }, ADMIN), emptyCategory)],
   ])('category attributes %s 400s without a category id', async (_label, invoke) => {
      const response = await invoke()
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ message: 'CATEGORY_ID_REQUIRED' })
   })

   it('category attributes GET 500s when the database fails', async () => {
      prismaMock.categoryAttribute.findMany.mockRejectedValue(new Error('down'))
      const response = await categoryAttributesGET(get(ADMIN), categoryContext())
      expect(response.status).toBe(500)
   })

   it('category attributes POST 400s empty links, 409s races, 500s failures', async () => {
      prismaMock.category.findUnique.mockResolvedValue({ id: 'cat-1' })
      prismaMock.attributeDefinition.findUnique.mockResolvedValue({ id: 'attr-1' })
      const malformed = await categoryAttributesPOST(json({}, ADMIN), categoryContext())
      expect(malformed.status).toBe(400)
      expect(await malformed.json()).toEqual({ message: 'INVALID_LINK' })

      prismaMock.categoryAttribute.create.mockRejectedValue({ code: 'P2002' })
      const race = await categoryAttributesPOST(
         json({ attributeId: 'attr-1' }, ADMIN),
         categoryContext()
      )
      expect(race.status).toBe(409)
      expect(await race.json()).toEqual({ message: 'ALREADY_LINKED' })

      prismaMock.categoryAttribute.create.mockRejectedValue(new Error('down'))
      const down = await categoryAttributesPOST(
         json({ attributeId: 'attr-1' }, ADMIN),
         categoryContext()
      )
      expect(down.status).toBe(500)
      expect(await down.json()).toEqual({ message: 'LINK_CREATE_FAILED' })
   })

   it('category attributes POST defaults isRequired and sortOrder', async () => {
      prismaMock.category.findUnique.mockResolvedValue({ id: 'cat-1' })
      prismaMock.attributeDefinition.findUnique.mockResolvedValue({ id: 'attr-1' })
      prismaMock.categoryAttribute.findUnique.mockResolvedValue(null)
      prismaMock.categoryAttribute.create.mockResolvedValue({ id: 'link-2' })

      const response = await categoryAttributesPOST(
         json({ attributeId: 'attr-1' }, ADMIN),
         categoryContext()
      )

      expect(response.status).toBe(201)
      expect(prismaMock.categoryAttribute.create).toHaveBeenCalledWith({
         data: {
            categoryId: 'cat-1',
            attributeId: 'attr-1',
            isRequired: false,
            sortOrder: 0,
         },
      })
   })

   it('category attributes DELETE requires auth, an id pair, and 500s cleanly', async () => {
      const anonymous = await categoryAttributesDELETE(
         get({}, 'http://localhost/api/admin/categories/cat-1/attributes?attributeId=attr-1'),
         categoryContext()
      )
      expect(anonymous.status).toBe(401)

      const missingQuery = await categoryAttributesDELETE(
         get(ADMIN, 'http://localhost/api/admin/categories/cat-1/attributes'),
         categoryContext()
      )
      expect(missingQuery.status).toBe(400)

      const blankCategory = await categoryAttributesDELETE(
         get(ADMIN, 'http://localhost/api/admin/categories//attributes?attributeId=attr-1'),
         emptyCategory
      )
      expect(blankCategory.status).toBe(400)

      prismaMock.categoryAttribute.deleteMany.mockRejectedValue(new Error('down'))
      const down = await categoryAttributesDELETE(
         get(ADMIN, 'http://localhost/api/admin/categories/cat-1/attributes?attributeId=attr-1'),
         categoryContext()
      )
      expect(down.status).toBe(500)
      expect(await down.json()).toEqual({ message: 'UNLINK_FAILED' })
   })

   it('variant matrix GET/POST and single variant PATCH require auth', async () => {
      const matrixGet = await variantsGET(get(), productContext())
      const matrixPost = await variantsPOST(
         json({ variants: [] }),
         productContext()
      )
      const singlePatch = await variantPATCH(json({ stock: 1 }), variantContext())
      const singleDelete = await variantDELETE(get(), variantContext())
      expect(matrixGet.status).toBe(401)
      expect(matrixPost.status).toBe(401)
      expect(singlePatch.status).toBe(401)
      expect(singleDelete.status).toBe(401)
   })

   it('variant matrix GET/POST 400s without ids and 500s on failures', async () => {
      const emptyProduct = call({ productId: '' })
      const noIdGet = await variantsGET(get(ADMIN), emptyProduct)
      expect(noIdGet.status).toBe(400)
      const noIdPost = await variantsPOST(json({ variants: [] }, ADMIN), emptyProduct)
      expect(noIdPost.status).toBe(400)

      prismaMock.product.findUnique.mockRejectedValue(new Error('down'))
      const downGet = await variantsGET(get(ADMIN), productContext())
      expect(downGet.status).toBe(500)
      const downPost = await variantsPOST(json({ variants: [] }, ADMIN), productContext())
      expect(downPost.status).toBe(500)
   })

   it('single variant PATCH/DELETE 400s without ids and 500s on failures', async () => {
      const emptyVariant = call({ productId: '', variantId: '' })
      const noIdPatch = await variantPATCH(json({ stock: 1 }, ADMIN), emptyVariant)
      expect(noIdPatch.status).toBe(400)
      const noIdDelete = await variantDELETE(get(ADMIN), emptyVariant)
      expect(noIdDelete.status).toBe(400)

      prismaMock.productVariant.findFirst.mockRejectedValue(new Error('down'))
      const downPatch = await variantPATCH(json({ stock: 1 }, ADMIN), variantContext())
      expect(downPatch.status).toBe(500)
   })

   it('single variant PATCH 400s malformed input and 404s on P2025', async () => {
      prismaMock.productVariant.findFirst.mockResolvedValue({
         id: 'var-1',
         price: null,
         discount: null,
         product: { price: 1000 },
      })
      const malformed = await variantPATCH(
         json({ stock: -1 }, ADMIN),
         variantContext()
      )
      expect(malformed.status).toBe(400)
      expect(await malformed.json()).toEqual({ message: 'INVALID_VARIANT' })

      prismaMock.productVariant.update.mockRejectedValue({ code: 'P2025' })
      const race = await variantPATCH(json({ stock: 1 }, ADMIN), variantContext())
      expect(race.status).toBe(404)
      expect(await race.json()).toEqual({ message: 'VARIANT_NOT_FOUND' })
   })
})

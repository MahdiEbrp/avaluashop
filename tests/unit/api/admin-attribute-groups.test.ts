import {
   DELETE as groupDELETE,
   GET as groupGET,
   PATCH as groupPATCH,
} from '@/app/api/admin/attribute-groups/[groupId]/route'
import {
   GET as groupsGET,
   POST as groupsPOST,
} from '@/app/api/admin/attribute-groups/route'
import {
   POST as optionsPOST,
   PUT as optionsPUT,
} from '@/app/api/admin/attributes/[attributeId]/options/route'
import { PUT as categoryAttributesPUT } from '@/app/api/admin/categories/[categoryId]/attributes/route'
import { POST as attributesPOST } from '@/app/api/admin/attributes/route'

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

const groupContext = (groupId = 'g1') => call({ groupId })
const attributeContext = (attributeId = 'a1') => call({ attributeId })
const categoryContext = (categoryId = 'c1') => call({ categoryId })

const uniqueViolation = () =>
   Object.assign(new Error('Unique constraint'), { code: 'P2002' })
const notFound = () =>
   Object.assign(new Error('Record not found'), { code: 'P2025' })

beforeEach(() => {
   silenceConsole()
})

describe('GET /api/admin/attribute-groups', () => {
   it('requires an admin', async () => {
      expect(await statusOf(groupsGET(get()))).toBe(403)
   })

   it('lists the sections in render order with their counts', async () => {
      prismaMock.attributeGroup.findMany.mockResolvedValue([
         { id: 'g1', name: 'مشخصات کلی', sortOrder: 0, _count: { definitions: 3 } },
      ])

      const response = await groupsGET(get(ADMIN))

      expect(response.status).toBe(200)
      expect(prismaMock.attributeGroup.findMany).toHaveBeenCalledWith(
         expect.objectContaining({
            orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
         })
      )
      expect(await response.json()).toEqual([
         { id: 'g1', name: 'مشخصات کلی', sortOrder: 0, _count: { definitions: 3 } },
      ])
   })

   it('answers 500 when the read throws', async () => {
      prismaMock.attributeGroup.findMany.mockRejectedValue(new Error('db down'))

      expect(await statusOf(groupsGET(get(ADMIN)))).toBe(500)
   })
})

describe('POST /api/admin/attribute-groups', () => {
   it('requires an admin', async () => {
      expect(await statusOf(groupsPOST(json({ name: 'نمایش' })))).toBe(403)
   })

   it('creates a section after the last one', async () => {
      prismaMock.attributeGroup.findUnique.mockResolvedValue(null)
      prismaMock.attributeGroup.aggregate.mockResolvedValue({
         _max: { sortOrder: 4 },
      })
      prismaMock.attributeGroup.create.mockResolvedValue({
         id: 'g9',
         name: 'صفحه‌نمایش',
         sortOrder: 5,
         isActive: true,
      })

      const response = await groupsPOST(
         json({ name: 'صفحه‌نمایش' }, ADMIN)
      )

      expect(response.status).toBe(201)
      /* Appending beats inserting at 0: a new section should not silently
         become the first table on every product page. */
      expect(prismaMock.attributeGroup.create).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({ sortOrder: 5 }),
         })
      )
   })

   it('starts at 0 on an empty table instead of NaN', async () => {
      prismaMock.attributeGroup.findUnique.mockResolvedValue(null)
      prismaMock.attributeGroup.aggregate.mockResolvedValue({
         _max: { sortOrder: null },
      })
      prismaMock.attributeGroup.create.mockResolvedValue({
         id: 'g1',
         name: 'اول',
         sortOrder: 0,
         isActive: true,
      })

      await groupsPOST(json({ name: 'اول' }, ADMIN))

      expect(prismaMock.attributeGroup.create).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({ sortOrder: 0 }),
         })
      )
   })

   it('answers 409 for a duplicate name', async () => {
      prismaMock.attributeGroup.findUnique.mockResolvedValue({ id: 'g1' })

      const response = await groupsPOST(json({ name: 'تکراری' }, ADMIN))

      expect(response.status).toBe(409)
      expect(await response.json()).toEqual({
         message: 'ATTRIBUTE_GROUP_NAME_EXISTS',
      })
   })

   it('answers 409 when the unique index wins a race', async () => {
      /* Two admins creating «نمایش» at the same moment: the pre-check passes
         for both, and the index is what actually decides. */
      prismaMock.attributeGroup.findUnique.mockResolvedValue(null)
      prismaMock.attributeGroup.aggregate.mockResolvedValue({
         _max: { sortOrder: null },
      })
      prismaMock.attributeGroup.create.mockRejectedValue(uniqueViolation())

      expect(await statusOf(groupsPOST(json({ name: 'نمایش' }, ADMIN)))).toBe(409)
   })

   it('answers 422 for a too-short name', async () => {
      expect(await statusOf(groupsPOST(json({ name: 'x' }, ADMIN)))).toBe(422)
   })

   it('honours an explicit sortOrder instead of appending', async () => {
      prismaMock.attributeGroup.findUnique.mockResolvedValue(null)
      prismaMock.attributeGroup.create.mockResolvedValue({
         id: 'g1',
         name: 'نمایش',
         sortOrder: 2,
         isActive: true,
      })

      const response = await groupsPOST(
         json({ name: 'نمایش', sortOrder: 2 }, ADMIN)
      )

      expect(response.status).toBe(201)
      /* Placing the section is a caller decision: no aggregate is asked for,
         so the number is not silently overwritten with "last". */
      expect(prismaMock.attributeGroup.aggregate).not.toHaveBeenCalled()
    })

   it('answers 500 when the insert fails for an unexpected reason', async () => {
      prismaMock.attributeGroup.findUnique.mockResolvedValue(null)
      prismaMock.attributeGroup.aggregate.mockResolvedValue({
         _max: { sortOrder: -1 },
      })
      prismaMock.attributeGroup.create.mockRejectedValue(new Error('disk full'))

      expect(await statusOf(groupsPOST(json({ name: 'نمایش' }, ADMIN)))).toBe(500)
   })
})

describe('/api/admin/attribute-groups/[groupId]', () => {
   it('requires an admin for every verb', async () => {
      /* One route file, four handlers, four separate guards: a missing check
         in any one of them would leave a write endpoint open. */
      expect(await statusOf(groupGET(get(), groupContext()))).toBe(403)
      expect(
         await statusOf(groupPATCH(json({ name: 'نمایش' }), groupContext()))
      ).toBe(403)
      expect(await statusOf(groupDELETE(get(), groupContext()))).toBe(403)
   })

   it('answers 400 without an id on patch and delete', async () => {
      expect(
         await statusOf(groupPATCH(json({ name: 'نمایش' }, ADMIN), call({})))
      ).toBe(400)
      expect(await statusOf(groupDELETE(get(ADMIN), call({})))).toBe(400)
   })

   it('answers 400 without an id', async () => {
      expect(await statusOf(groupGET(get(ADMIN), call({})))).toBe(400)
   })

   it('returns one section with its attributes', async () => {
      prismaMock.attributeGroup.findUnique.mockResolvedValue({
         id: 'g1',
         name: 'مشخصات کلی',
         definitions: [],
      })

      expect(await statusOf(groupGET(get(ADMIN), groupContext()))).toBe(200)
   })

   it('answers 404 for a missing section', async () => {
      prismaMock.attributeGroup.findUnique.mockResolvedValue(null)

      expect(await statusOf(groupGET(get(ADMIN), groupContext()))).toBe(404)
   })

   it('renames a section', async () => {
      prismaMock.attributeGroup.update.mockResolvedValue({
         id: 'g1',
         name: 'نام تازه',
      })

      const response = await groupPATCH(
         json({ name: 'نام تازه' }, ADMIN),
         groupContext()
      )

      expect(response.status).toBe(200)
   })

   it('rejects an empty patch', async () => {
      expect(
         await statusOf(groupPATCH(json({}, ADMIN), groupContext()))
      ).toBe(422)
   })

   it('answers 409 when renaming onto an existing name', async () => {
      prismaMock.attributeGroup.update.mockRejectedValue(uniqueViolation())

      expect(
         await statusOf(groupPATCH(json({ name: 'تکراری' }, ADMIN), groupContext()))
      ).toBe(409)
   })

   it('answers 404 when the row vanishes between the read and the write', async () => {
      /* The pre-check passes and the update is what discovers the row is
         gone — the P2025 path, not the not-found branch. */
      prismaMock.attributeGroup.findUnique.mockResolvedValue({
         id: 'g1',
         name: 'قدیمی',
      })
      prismaMock.attributeGroup.update.mockRejectedValue(notFound())

      expect(
         await statusOf(groupPATCH(json({ name: 'جدید' }, ADMIN), groupContext()))
      ).toBe(404)
   })

   it('answers 404 when a missing section is patched', async () => {
      prismaMock.attributeGroup.update.mockRejectedValue(notFound())

      expect(
         await statusOf(groupPATCH(json({ name: 'x۲' }, ADMIN), groupContext()))
      ).toBe(404)
   })

   it('ungroups the attributes before deleting the section', async () => {
      prismaMock.attributeDefinition.updateMany.mockResolvedValue({ count: 3 })
      prismaMock.attributeGroup.delete.mockResolvedValue({ id: 'g1' })

      const response = await groupDELETE(get(ADMIN), groupContext())

      /* The attributes survive; only the section goes. */
      expect(prismaMock.attributeDefinition.updateMany).toHaveBeenCalledWith({
         where: { groupId: 'g1' },
         data: { groupId: null },
      })
      expect(prismaMock.attributeDefinition.delete).not.toHaveBeenCalled()
      expect(await response.json()).toEqual({ deleted: true, ungrouped: 3 })
   })

   it('answers 500 when a read, patch or delete throws unexpectedly', async () => {
      prismaMock.attributeGroup.findUnique.mockRejectedValue(new Error('boom'))
      expect(await statusOf(groupGET(get(ADMIN), groupContext()))).toBe(500)

      prismaMock.attributeGroup.update.mockRejectedValue(new Error('boom'))
      expect(
         await statusOf(groupPATCH(json({ name: 'نمایش' }, ADMIN), groupContext()))
      ).toBe(500)

      prismaMock.attributeDefinition.updateMany.mockRejectedValue(
         new Error('boom')
      )
      expect(await statusOf(groupDELETE(get(ADMIN), groupContext()))).toBe(500)
   })

   it('answers 404 when deleting a missing section', async () => {
      prismaMock.attributeDefinition.updateMany.mockResolvedValue({ count: 0 })
      prismaMock.attributeGroup.delete.mockRejectedValue(notFound())

      expect(await statusOf(groupDELETE(get(ADMIN), groupContext()))).toBe(404)
   })
})

describe('POST /api/admin/attributes with a group', () => {
   it('stores the group and the global flag', async () => {
      prismaMock.attributeGroup.findUnique.mockResolvedValue({ id: 'g1' })
      prismaMock.attributeDefinition.findMany.mockResolvedValue([])
      prismaMock.attributeDefinition.create.mockResolvedValue({ id: 'a1' })

      await attributesPOST(
         json(
            { name: 'اندازه', type: 'TEXT', groupId: 'g1', isGlobal: true },
            ADMIN
         )
      )

      expect(prismaMock.attributeDefinition.create).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({ groupId: 'g1', isGlobal: true }),
         })
      )
   })

   it('answers 422 for a group that does not exist', async () => {
      prismaMock.attributeGroup.findUnique.mockResolvedValue(null)

      const response = await attributesPOST(
         json({ name: 'اندازه', type: 'TEXT', groupId: 'ghost' }, ADMIN)
      )

      /* A dangling id would reach Prisma as a foreign-key violation and come
         back as a 500; refusing it here names the actual problem. */
      expect(response.status).toBe(422)
      expect(await response.json()).toEqual({
         message: 'ATTRIBUTE_GROUP_NOT_FOUND',
      })
   })
})

describe('POST /api/admin/attributes/:id/options', () => {
   it('requires an admin and an id', async () => {
      expect(
         await statusOf(
            optionsPOST(json({ label: 'مشکی', value: 'black' }), attributeContext())
         )
      ).toBe(403)
      expect(
         await statusOf(
            optionsPOST(
               json({ label: 'مشکی', value: 'black' }, ADMIN),
               attributeContext('')
            )
         )
      ).toBe(400)
   })

   it('appends the option after the last one', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue({
         id: 'a1',
         type: 'COLOR',
         isActive: true,
      })
      prismaMock.attributeOption.findUnique.mockResolvedValue(null)
      prismaMock.attributeOption.count.mockResolvedValue(2)
      prismaMock.attributeOption.create.mockResolvedValue({
         id: 'o3',
         label: 'مشکی',
         value: 'black',
      })

      const response = await optionsPOST(
         json({ label: 'مشکی', value: 'black', colorCode: '#000000' }, ADMIN),
         attributeContext()
      )

      expect(response.status).toBe(201)
      /* Appended, not inserted: `sortOrder` is the count of what exists. */
      expect(prismaMock.attributeOption.create).toHaveBeenCalledWith({
         data: {
            definitionId: 'a1',
            label: 'مشکی',
            value: 'black',
            colorCode: '#000000',
            sortOrder: 2,
         },
      })
   })

   it('returns the existing option instead of duplicating it', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue({
         id: 'a1',
         type: 'COLOR',
         isActive: true,
      })
      prismaMock.attributeOption.findUnique.mockResolvedValue({
         id: 'o1',
         label: 'مشکی',
      })

      const response = await optionsPOST(
         json({ label: 'مشکی', value: 'black' }, ADMIN),
         attributeContext()
      )

      /* A retried POST is harmless: the same value is the same option. */
      expect(response.status).toBe(200)
      expect(prismaMock.attributeOption.create).not.toHaveBeenCalled()
   })

   it('answers 404 for an archived definition', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue({
         id: 'a1',
         type: 'COLOR',
         isActive: false,
      })

      expect(
         await statusOf(
            optionsPOST(json({ label: 'مشکی', value: 'black' }, ADMIN), attributeContext())
         )
      ).toBe(404)
   })

   it('answers 400 for a malformed body', async () => {
      expect(
         await statusOf(
            optionsPOST(json({ label: '', value: '' }, ADMIN), attributeContext())
         )
      ).toBe(400)
   })

   it('answers 409 when the unique index wins a race', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue({
         id: 'a1',
         type: 'COLOR',
         isActive: true,
      })
      prismaMock.attributeOption.findUnique.mockResolvedValue(null)
      prismaMock.attributeOption.count.mockResolvedValue(0)
      prismaMock.attributeOption.create.mockRejectedValue(uniqueViolation())

      expect(
         await statusOf(
            optionsPOST(json({ label: 'مشکی', value: 'black' }, ADMIN), attributeContext())
         )
      ).toBe(409)
   })

   it('answers 500 when the insert fails for an unexpected reason', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue({
         id: 'a1',
         type: 'COLOR',
         isActive: true,
      })
      prismaMock.attributeOption.findUnique.mockResolvedValue(null)
      prismaMock.attributeOption.count.mockResolvedValue(0)
      prismaMock.attributeOption.create.mockRejectedValue(new Error('disk full'))

      expect(
         await statusOf(
            optionsPOST(json({ label: 'مشکی', value: 'black' }, ADMIN), attributeContext())
         )
      ).toBe(500)
   })
})

describe('PUT /api/admin/attributes/:id/options', () => {
   it('requires an admin and an id on replace', async () => {
      expect(
         await statusOf(optionsPUT(json({ options: [] }), attributeContext()))
      ).toBe(403)
      expect(
         await statusOf(optionsPUT(json({ options: [] }, ADMIN), attributeContext('')))
      ).toBe(400)
   })

   it('drops the stored options the payload left out', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue(definition)
      prismaMock.attributeOption.findMany
         .mockResolvedValueOnce([{ id: 'o1', _count: { values: 0 } }])
         .mockResolvedValueOnce([])
      prismaMock.attributeOption.update.mockResolvedValue({})
      prismaMock.attributeOption.deleteMany.mockResolvedValue({ count: 1 })
      prismaMock.$transaction.mockImplementation(
         (callback: (tx: unknown) => Promise<unknown>) =>
            callback({ attributeOption: prismaMock.attributeOption })
      )

      await optionsPUT(
         json({ options: [{ label: 'مشکی', value: 'black' }] }, ADMIN),
         attributeContext()
      )

      /* The list is replaced wholesale: what the payload omits is gone, and
         the delete names the ids rather than the definition. */
      expect(prismaMock.attributeOption.deleteMany).toHaveBeenCalledWith({
         where: { id: { in: ['o1'] } },
      })
   })

   it('answers 500 when the write fails for an unexpected reason', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue(definition)
      prismaMock.attributeOption.findMany.mockResolvedValue([])
      prismaMock.attributeOption.create.mockRejectedValue(new Error('boom'))
      prismaMock.$transaction.mockImplementation(
         (callback: (tx: unknown) => Promise<unknown>) =>
            callback({ attributeOption: prismaMock.attributeOption })
      )

      expect(
         await statusOf(
            optionsPUT(
               json({ options: [{ label: 'مشکی', value: 'black' }] }, ADMIN),
               attributeContext()
            )
         )
      ).toBe(500)
   })

   const definition = { id: 'a1', type: 'COLOR', isActive: true }

   it('replaces the list in the given order', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue(definition)
      prismaMock.attributeOption.findMany
         .mockResolvedValueOnce([
            { id: 'o1', _count: { values: 0 } },
            { id: 'o2', _count: { values: 0 } },
         ])
         .mockResolvedValueOnce([])
      prismaMock.attributeOption.update.mockResolvedValue({})
      prismaMock.$transaction.mockImplementation(
         (callback: (tx: unknown) => Promise<unknown>) =>
            callback({
               attributeOption: prismaMock.attributeOption,
            })
      )

      const response = await optionsPUT(
         json(
            {
               options: [
                  { id: 'o2', label: 'سفید', value: 'white' },
                  { id: 'o1', label: 'مشکی', value: 'black' },
               ],
            },
            ADMIN
         ),
         attributeContext()
      )

      expect(response.status).toBe(200)
      /* The order is the array's order, not the previous `sortOrder`. */
      expect(prismaMock.attributeOption.update).toHaveBeenCalledWith({
         where: { id: 'o2' },
         data: expect.objectContaining({ sortOrder: 0 }),
      })
      expect(prismaMock.attributeOption.update).toHaveBeenCalledWith({
         where: { id: 'o1' },
         data: expect.objectContaining({ sortOrder: 1 }),
      })
   })

   it('refuses to drop an option products still reference', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue(definition)
      prismaMock.attributeOption.findMany.mockResolvedValueOnce([
         { id: 'o1', _count: { values: 4 } },
      ])

      const response = await optionsPUT(
         json({ options: [] }, ADMIN),
         attributeContext()
      )

      expect(response.status).toBe(409)
      expect(await response.json()).toEqual({ message: 'OPTION_IN_USE' })
      /* Nothing was written: the transaction never opened. */
      expect(prismaMock.$transaction).not.toHaveBeenCalled()
   })

   it('rejects duplicate values in one list', async () => {
      const response = await optionsPUT(
         json(
            {
               options: [
                  { label: 'الف', value: 'dup' },
                  { label: 'ب', value: 'dup' },
               ],
            },
            ADMIN
         ),
         attributeContext()
      )

      expect(response.status).toBe(422)
   })

   it('answers 404 for an archived or missing attribute', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue({
         id: 'a1',
         type: 'COLOR',
         isActive: false,
      })

      expect(
         await statusOf(
            optionsPUT(json({ options: [] }, ADMIN), attributeContext())
         )
      ).toBe(404)
   })
})

describe('PUT /api/admin/categories/:id/attributes', () => {
   it('answers 400 without a category id', async () => {
      expect(
         await statusOf(
            categoryAttributesPUT(
               json({ attributes: [] }, ADMIN),
               categoryContext('')
            )
         )
      ).toBe(400)
   })

   it('answers 422 for a body that is not a list', async () => {
      prismaMock.category.findUnique.mockResolvedValue({ id: 'c1' })

      expect(
         await statusOf(
            categoryAttributesPUT(json({ attributes: 'nope' }, ADMIN), categoryContext())
         )
      ).toBe(422)
   })

   it('answers 500 when the transaction fails', async () => {
      prismaMock.category.findUnique.mockResolvedValue({ id: 'c1' })
      /* The ids are verified to exist before the transaction opens. */
      prismaMock.attributeDefinition.findMany.mockResolvedValue([{ id: 'a1' }])
      prismaMock.$transaction.mockRejectedValue(new Error('boom'))

      expect(
         await statusOf(
            categoryAttributesPUT(
               json({ attributes: [{ attributeId: 'a1' }] }, ADMIN),
               categoryContext()
            )
         )
      ).toBe(500)
   })

   it('defaults the required flag to false when the client omits it', async () => {
      prismaMock.category.findUnique.mockResolvedValue({ id: 'c1' })
      prismaMock.attributeDefinition.findMany.mockResolvedValue([{ id: 'a1' }])
      prismaMock.$transaction.mockImplementation(
         (callback: (tx: unknown) => Promise<unknown>) =>
            callback({
               categoryAttribute: prismaMock.categoryAttribute,
            })
      )
      prismaMock.categoryAttribute.deleteMany.mockResolvedValue({ count: 0 })
      prismaMock.categoryAttribute.create.mockResolvedValue({})
      prismaMock.categoryAttribute.findMany.mockResolvedValue([])

      await categoryAttributesPUT(
         json({ attributes: [{ attributeId: 'a1' }] }, ADMIN),
         categoryContext()
      )

      /* Omitted means «not required», not `undefined` in a non-null column. */
      expect(prismaMock.categoryAttribute.create).toHaveBeenCalledWith({
         data: {
            categoryId: 'c1',
            attributeId: 'a1',
            isRequired: false,
            sortOrder: 0,
         },
      })
   })

   const twoDefinitions = [{ id: 'a1' }, { id: 'a2' }]

   it('requires an admin', async () => {
      expect(
         await statusOf(
            categoryAttributesPUT(
               json({ attributes: [] }),
               categoryContext()
            )
         )
      ).toBe(403)
   })

   it('replaces the list in the given order, in one transaction', async () => {
      prismaMock.category.findUnique.mockResolvedValue({ id: 'c1' })
      prismaMock.attributeDefinition.findMany.mockResolvedValue(twoDefinitions)
      prismaMock.categoryAttribute.deleteMany.mockResolvedValue({ count: 0 })
      prismaMock.categoryAttribute.create.mockResolvedValue({})
      prismaMock.categoryAttribute.findMany.mockResolvedValue([])
      prismaMock.$transaction.mockImplementation(
         (callback: (tx: unknown) => Promise<unknown>) =>
            callback({ categoryAttribute: prismaMock.categoryAttribute })
      )

      const response = await categoryAttributesPUT(
         json(
            {
               attributes: [
                  { attributeId: 'a2', isRequired: true },
                  { attributeId: 'a1', isRequired: false },
               ],
            },
            ADMIN
         ),
         categoryContext()
      )

      expect(response.status).toBe(200)
      expect(prismaMock.categoryAttribute.deleteMany).toHaveBeenCalledWith({
         where: { categoryId: 'c1' },
      })
      /* Order follows the array: the wizard renders the fields in this order. */
      expect(prismaMock.categoryAttribute.create).toHaveBeenCalledWith({
         data: expect.objectContaining({
            attributeId: 'a2',
            sortOrder: 0,
            isRequired: true,
         }),
      })
      expect(prismaMock.categoryAttribute.create).toHaveBeenCalledWith({
         data: expect.objectContaining({ attributeId: 'a1', sortOrder: 1 }),
      })
   })

   it('never deletes product values when unlinking', async () => {
      prismaMock.category.findUnique.mockResolvedValue({ id: 'c1' })
      prismaMock.attributeDefinition.findMany.mockResolvedValue([])
      prismaMock.categoryAttribute.deleteMany.mockResolvedValue({ count: 3 })
      prismaMock.categoryAttribute.findMany.mockResolvedValue([])
      prismaMock.$transaction.mockImplementation(
         (callback: (tx: unknown) => Promise<unknown>) =>
            callback({ categoryAttribute: prismaMock.categoryAttribute })
      )

      await categoryAttributesPUT(
         json({ attributes: [] }, ADMIN),
         categoryContext()
      )

      /* The link is a form definition, not the data. Removing it must leave
         every stored value where it is. */
      expect(prismaMock.productAttributeValue.delete).not.toHaveBeenCalled()
      expect(prismaMock.productAttributeValue.deleteMany).not.toHaveBeenCalled()
   })

   it('rejects a duplicated attribute id', async () => {
      prismaMock.category.findUnique.mockResolvedValue({ id: 'c1' })

      expect(
         await statusOf(
            categoryAttributesPUT(
               json(
                  {
                     attributes: [
                        { attributeId: 'a1' },
                        { attributeId: 'a1' },
                     ],
                  },
                  ADMIN
               ),
               categoryContext()
            )
         )
      ).toBe(422)
   })

   it('answers 422 for an attribute that does not exist', async () => {
      prismaMock.category.findUnique.mockResolvedValue({ id: 'c1' })
      prismaMock.attributeDefinition.findMany.mockResolvedValue([{ id: 'a1' }])

      const response = await categoryAttributesPUT(
         json({ attributes: [{ attributeId: 'a1' }, { attributeId: 'ghost' }] }, ADMIN),
         categoryContext()
      )

      expect(response.status).toBe(422)
      expect(await response.json()).toEqual({ message: 'ATTRIBUTE_NOT_FOUND' })
   })

   it('answers 404 for a category that does not exist', async () => {
      prismaMock.category.findUnique.mockResolvedValue(null)

      expect(
         await statusOf(
            categoryAttributesPUT(
               json({ attributes: [] }, ADMIN),
               categoryContext()
            )
         )
      ).toBe(404)
   })
})

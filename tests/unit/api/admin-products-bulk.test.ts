import { BULK_LIMIT, POST as bulkPOST } from '@/app/api/admin/products/bulk/route'

import { ADMIN, json, prismaMock, silenceConsole } from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/cache', () => import('../support/cache'))

beforeEach(() => {
   silenceConsole()
})

const rows = (...pairs: [string, boolean][]) =>
   pairs.map(([id, isAvailable]) => ({ id, isAvailable }))

describe('POST /api/admin/products/bulk', () => {
   it('refuses a caller without the admin role', async () => {
      const res = await bulkPOST(json({ ids: ['p1'], action: 'publish' }, {}))

      expect(res.status).toBe(403)
      expect(prismaMock.product.findMany).not.toHaveBeenCalled()
   })

   it('only counts the rows whose state actually changed', async () => {
      /* Three selected, one already available. Claiming «۳ به‌روزرسانی شد»
         would be false, and the admin has no way to tell. */
      prismaMock.product.findMany.mockResolvedValue(
         rows(['p1', false], ['p2', true], ['p3', false])
      )

      const res = await bulkPOST(
         json({ ids: ['p1', 'p2', 'p3'], action: 'publish' }, ADMIN)
      )

      expect(await res.json()).toEqual({ updated: 2, unchanged: 1, skipped: 0 })
      expect(prismaMock.product.updateMany).toHaveBeenCalledWith(
         expect.objectContaining({
            where: { id: { in: ['p1', 'p3'] } },
            data: { isAvailable: true },
         })
      )
   })

   it('reports ids that no longer exist separately from unchanged ones', async () => {
      /* A stale tab: p9 was deleted since the list rendered. The other rows
         still change, so this is a warning, not a failure. */
      prismaMock.product.findMany.mockResolvedValue(rows(['p1', false]))

      const res = await bulkPOST(
         json({ ids: ['p1', 'p9'], action: 'publish' }, ADMIN)
      )

      expect(await res.json()).toEqual({ updated: 1, unchanged: 0, skipped: 1 })
   })

   it('writes nothing when every row is already in the requested state', async () => {
      prismaMock.product.findMany.mockResolvedValue(rows(['p1', true]))

      const res = await bulkPOST(
         json({ ids: ['p1'], action: 'publish' }, ADMIN)
      )

      expect(await res.json()).toEqual({ updated: 0, unchanged: 1, skipped: 0 })
      expect(prismaMock.product.updateMany).not.toHaveBeenCalled()
      /* No audit row either: nothing happened, and an audit log full of
         no-op entries is a log nobody reads. */
      expect(prismaMock.auditLog.create).not.toHaveBeenCalled()
   })

   it('audits one row per product, with the before and after state', async () => {
      prismaMock.product.findMany.mockResolvedValue(
         rows(['p1', true], ['p2', true])
      )

      await bulkPOST(
         json({ ids: ['p1', 'p2'], action: 'unpublish' }, ADMIN)
      )

      expect(prismaMock.auditLog.create).toHaveBeenCalledTimes(2)
      expect(prismaMock.auditLog.create).toHaveBeenCalledWith({
         data: expect.objectContaining({
            actorId: 'owner-1',
            action: 'PRODUCT_UNPUBLISH',
            entityType: 'Product',
            entityId: 'p1',
            changes: { isAvailable: { from: true, to: false } },
            metadata: { via: 'bulk' },
         }),
      })
   })

   it('rejects an action that is not one of the two bulk actions', async () => {
      const res = await bulkPOST(
         json({ ids: ['p1'], action: 'delete' }, ADMIN)
      )

      expect(res.status).toBe(400)
      expect(prismaMock.product.findMany).not.toHaveBeenCalled()
   })

   it('rejects an empty selection', async () => {
      const res = await bulkPOST(json({ ids: [], action: 'publish' }, ADMIN))

      expect(res.status).toBe(400)
   })

   it(`caps the selection at ${BULK_LIMIT} rows`, async () => {
      /* A bulk action is meant to be reviewed. 200 rows is already more than
         anyone can check on screen; beyond that it is an accident waiting for
         a confirmation click. */
      const ids = Array.from({ length: BULK_LIMIT + 1 }, (_, i) => `p${i}`)

      const res = await bulkPOST(json({ ids, action: 'publish' }, ADMIN))

      expect(res.status).toBe(400)
      expect(prismaMock.product.findMany).not.toHaveBeenCalled()
   })

   it('rejects a body that is not JSON', async () => {
      const req = new Request('http://localhost/api/test', {
         method: 'POST',
         headers: { 'content-type': 'application/json', ...ADMIN },
         body: '{not json',
      })

      const response = await bulkPOST(req)

      expect(response.status).toBe(400)
   })
})

describe('POST /api/admin/products/bulk — schema branches', () => {
   it('rejects a body with no ids field at all', async () => {
      const res = await bulkPOST(json({ action: 'publish' }, ADMIN))

      expect(res.status).toBe(400)
   })

   it('rejects an ids value that is not an array of strings', async () => {
      const notAnArray = await bulkPOST(
         json({ ids: 'p1', action: 'publish' }, ADMIN)
      )
      expect(notAnArray.status).toBe(400)

      const notStrings = await bulkPOST(
         json({ ids: [1, 2], action: 'publish' }, ADMIN)
      )
      expect(notStrings.status).toBe(400)
   })

   it('rejects an empty id string', async () => {
      /* `''` would reach `findMany` as a valid-but-matching-nothing id; it is a
         client bug and should not look like a successful no-op. */
      const res = await bulkPOST(json({ ids: [''], action: 'publish' }, ADMIN))

      expect(res.status).toBe(400)
   })

   it('rethrows an error that is not a validation error', async () => {
      /* Only `ZodError` becomes a 400. Anything else is a server fault and must
         not be dressed up as the caller's mistake — the test asserts it escapes
         rather than being swallowed into a 400. */
      prismaMock.product.findMany.mockRejectedValueOnce(new Error('connection lost'))

      await expect(
         bulkPOST(json({ ids: ['p1'], action: 'publish' }, ADMIN))
      ).rejects.toThrow('connection lost')
   })
})

describe('POST /api/admin/products/bulk — validation message', () => {
   it('passes the first Zod message through so the caller sees a Persian reason', async () => {
      /* `error.issues[0]?.message` is what carries «حداقل یک محصول باید انتخاب
         شود» to the admin. A bare 400 with a generic string would leave them
         guessing which of the two limits they hit. */
      const res = await bulkPOST(json({ ids: [], action: 'publish' }, ADMIN))

      expect(await res.json()).toMatchObject({
         error: expect.stringContaining('محصول'),
      })
   })
})

describe('POST /api/admin/products/bulk — unexpected failures', () => {
   it('does not swallow a database failure as a validation error', async () => {
      /* Only `safeParse` produces a 400. A route that caught everything would
         answer «درخواست نامعتبر» for an outage, and the admin would spend the
         next hour looking at their selection instead of at the database. */
      prismaMock.product.findMany.mockRejectedValue(new Error('connection lost'))

      await expect(
         bulkPOST(json({ ids: ['p1'], action: 'publish' }, ADMIN))
      ).rejects.toThrow('connection lost')
   })
})

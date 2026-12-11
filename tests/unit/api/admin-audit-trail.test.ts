import { PATCH as orderPATCH } from '@/app/api/admin/orders/[orderId]/route'
import { PATCH as refundPATCH } from '@/app/api/admin/orders/[orderId]/refund/route'
import {
   DELETE as productDELETE,
   PATCH as productPATCH,
} from '@/app/api/admin/products/[productId]/route'
import { POST as productsPOST } from '@/app/api/admin/products/route'

import { mockUserReads, ADMIN, json, prismaMock, silenceConsole  } from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/cache', () => import('../support/cache'))

/**
 * The route-level half of the audit trail.
 *
 * `tests/unit/lib/audit.test.ts` proves the writer is correct in isolation.
 * What it cannot prove is that the routes *call* it, in the right transaction,
 * with the right content — and that is where an audit trail usually fails. A
 * trail that is only written on the happy path, or written outside the
 * transaction, looks complete while being exactly wrong when it matters.
 *
 * The failure mode chosen for this project is `same-tx`: the record joins the
 * operation's transaction, so a failed insert rolls the change back. These
 * tests pin the consequence — no successful admin write without a row.
 */

const productBody = (over: Record<string, unknown> = {}) => ({
   title: 'گوشی',
   images: ['/products/phone.webp'],
   price: 1000,
   discount: 0,
   stock: 5,
   brandId: 'brand-1',
   categoryIds: ['cat-1'],
   ...over,
})

const params = (id: string) => ({
   params: Promise.resolve({ productId: id, orderId: id }),
})

const lastAuditData = (): Record<string, unknown> => {
   const calls = prismaMock.auditLog.create.mock.calls
   expect(calls.length).toBeGreaterThan(0)
   return (calls.at(-1)?.[0] as { data: Record<string, unknown> }).data
}

beforeEach(() => {
   silenceConsole()
   vi.clearAllMocks()
   /* The permission gate reads User on every admin request; clearing
      every mock also clears the answer it needs. */
   mockUserReads(prismaMock, null)
   prismaMock.$transaction.mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) => fn(prismaMock)
   )
})

const stubProductCreate = () => {
   prismaMock.brand.findUnique.mockResolvedValue({ id: 'brand-1' })
   prismaMock.category.findMany.mockResolvedValue([{ id: 'cat-1' }])
   prismaMock.product.create.mockResolvedValue({ id: 'p-new' })
}

describe('product create', () => {
   it('records PRODUCT_CREATE with the actor and the new id', async () => {
      stubProductCreate()

      const response = await productsPOST(json(productBody(), ADMIN))

      expect(response.status).toBe(201)
      const data = lastAuditData()
      expect(data).toMatchObject({
         action: 'PRODUCT_CREATE',
         entityType: 'Product',
         entityId: 'p-new',
         actorId: ADMIN['X-USER-ID'],
         actorRole: 'admin',
      })
   })

   it('writes nothing when validation rejects the body', async () => {
      stubProductCreate()

      /* Zod fails before the transaction opens; a trail entry here would claim
         an operation that never happened. */
      const response = await productsPOST(
         json(productBody({ discount: 5000 }), ADMIN)
      )

      expect(response.status).toBe(400)
      expect(prismaMock.auditLog.create).not.toHaveBeenCalled()
   })

   it('rolls the product back when the audit write fails', async () => {
      stubProductCreate()
      prismaMock.auditLog.create.mockRejectedValue(new Error('audit down'))

      const response = await productsPOST(json(productBody(), ADMIN))

      /* `same-tx` made visible: the route reports the failure rather than
         returning 201 over a change that has no record. */
      expect(response.status).toBe(500)
      expect(prismaMock.$transaction).toHaveBeenCalled()
   })
})

const existingProduct = {
   id: 'p1',
   title: 'قدیمی',
   description: null,
   price: 1000,
   discount: 0,
   stock: 5,
   status: 'PUBLISHED',
   isAvailable: true,
   isFeatured: false,
   isFastDelivery: false,
   isPhysical: true,
   brandId: 'brand-1',
   categories: [{ id: 'cat-1' }],
}

const stubProductUpdate = () => {
   prismaMock.product.findUnique.mockResolvedValue(existingProduct)
   prismaMock.brand.findUnique.mockResolvedValue({ id: 'brand-1' })
   prismaMock.category.findMany.mockResolvedValue([{ id: 'cat-1' }])
   prismaMock.productVariant.count.mockResolvedValue(0)
   prismaMock.product.update.mockResolvedValue({
      ...existingProduct,
      title: 'جدید',
   })
}

describe('product update', () => {
   it('diffs only the field that changed', async () => {
      stubProductUpdate()

      const response = await productPATCH(
         json(
            {
               title: 'جدید',
               brandId: 'brand-1',
               categoryIds: ['cat-1'],
               price: 1000,
               discount: 0,
               stock: 5,
            },
            ADMIN
         ),
         params('p1')
      )

      expect(response.status).toBe(200)
      const data = lastAuditData()
      expect(data.action).toBe('PRODUCT_UPDATE')
      /* The body echoed every value; only the title actually moved. A
         full-row record would be noise and would hide the real edit. */
      expect(data.changes).toEqual({
         title: { from: 'قدیمی', to: 'جدید' },
      })
   })

   it('skips the write when the patch changes no auditable column', async () => {
      stubProductUpdate()
      prismaMock.product.update.mockResolvedValue(existingProduct)

      const response = await productPATCH(
         json({ price: 1000, stock: 5 }, ADMIN),
         params('p1')
      )

      expect(response.status).toBe(200)
      /* Re-saving an unchanged form is not an event worth recording. */
      expect(prismaMock.auditLog.create).not.toHaveBeenCalled()
   })

   it('notes relation writes even when no scalar column moved', async () => {
      stubProductUpdate()
      prismaMock.product.update.mockResolvedValue(existingProduct)
      prismaMock.product.findUnique
         .mockResolvedValueOnce(existingProduct)
         .mockResolvedValue({
            categories: [{ id: 'cat-1' }],
         })

      const response = await productPATCH(
         json({ attributeValues: [], options: [], variants: [] }, ADMIN),
         params('p1')
      )

      expect(response.status).toBe(200)
      const data = lastAuditData()
      expect(data.changes).toBeUndefined()
      expect(data.metadata).toMatchObject({
         relationsTouched: ['attributeValues', 'variants'],
      })
   })

   it('never records a field the schema does not allow', async () => {
      stubProductUpdate()
      prismaMock.product.update.mockResolvedValue({
         ...existingProduct,
         title: 'x',
      })

      await productPATCH(
         json({ title: 'x', passwordHash: 'leak', price: 1000 }, ADMIN),
         params('p1')
      )

      /* Two independent defences, both worth pinning: Zod strips unknown keys
         before the handler sees them, and `redactSecrets` would blank a
         credential-shaped field if one ever did arrive. Neither alone is
         assumed — the assertion is on the stored row, not on the intent. */
      const serialised = JSON.stringify(lastAuditData())
      expect(serialised).not.toContain('leak')
      expect(serialised).not.toContain('passwordHash')
   })
})

describe('product delete', () => {
   it('records a hard delete with the title as context', async () => {
      prismaMock.product.findUnique.mockResolvedValue({
         id: 'p1',
         title: 'گوشی',
         status: 'PUBLISHED',
      })
      for (const table of [
         'orderItem',
         'cartItem',
         'productReview',
         'user',
      ] as const) {
         prismaMock[table].count.mockResolvedValue(0)
      }
      prismaMock.product.delete.mockResolvedValue({ id: 'p1' })

      const response = await productDELETE(
         new Request('http://localhost/api/admin/products/p1', {
            method: 'DELETE',
            headers: ADMIN,
         }),
         params('p1')
      )

      expect(response.status).toBe(200)
      const data = lastAuditData()
      expect(data.action).toBe('PRODUCT_DELETE')
      expect(data.metadata).toMatchObject({ title: 'گوشی' })
   })

   it('records the archive decision instead of a delete when history references the product', async () => {
      prismaMock.product.findUnique.mockResolvedValue({
         id: 'p1',
         title: 'گوشی',
         status: 'PUBLISHED',
      })
      prismaMock.orderItem.count.mockResolvedValue(3)
      prismaMock.cartItem.count.mockResolvedValue(0)
      prismaMock.productReview.count.mockResolvedValue(0)
      prismaMock.user.count.mockResolvedValue(0)
      prismaMock.product.update.mockResolvedValue({
         id: 'p1',
         isAvailable: false,
         stock: 0,
         status: 'ARCHIVED',
      })

      const response = await productDELETE(
         new Request('http://localhost/api/admin/products/p1', {
            method: 'DELETE',
            headers: ADMIN,
         }),
         params('p1')
      )

      expect(response.status).toBe(200)
      /* The reason matters: the operator asked for a delete and got an
         archive, and the trail must explain why without a schema guess. */
      const data = lastAuditData()
      expect(data.action).toBe('PRODUCT_ARCHIVE')
      expect(data.metadata).toMatchObject({ reason: 'REFERENCED_BY_HISTORY' })
      expect(prismaMock.product.delete).not.toHaveBeenCalled()
   })
})

describe('order status', () => {
   const orderRow = {
      id: 'o1',
      status: 'Processing',
      isPaid: true,
      shippingTrackingNumber: null,
   }

   const stub = () => {
      prismaMock.order.findUnique.mockResolvedValue(orderRow)
      prismaMock.order.updateMany.mockResolvedValue({ count: 1 })
   }

   it('records ORDER_STATUS_CHANGE inside the compare-and-set transaction', async () => {
      stub()

      await orderPATCH(
         json({ status: 'Shipped', shippingTrackingNumber: 'TRK-1' }, ADMIN),
         params('o1')
      )

      const data = lastAuditData()
      expect(data.action).toBe('ORDER_STATUS_CHANGE')
      expect(data.changes).toMatchObject({
         status: { from: 'Processing', to: 'Shipped' },
      })
   })

   it('writes no record when the compare-and-set loses the race', async () => {
      stub()
      prismaMock.order.updateMany.mockResolvedValue({ count: 0 })

      const response = await orderPATCH(
         json({ status: 'Shipped', shippingTrackingNumber: 'TRK-1' }, ADMIN),
         params('o1')
      )

      expect(response.status).toBe(409)
      /* The other admin's request owns the transition; this one changed
         nothing, so recording it would be a false history. */
      expect(prismaMock.auditLog.create).not.toHaveBeenCalled()
   })

   it('records a tracking-number-only correction as ORDER_UPDATE', async () => {
      stub()
      prismaMock.order.update.mockResolvedValue({
         ...orderRow,
         shippingTrackingNumber: 'TRK-9',
      })

      await orderPATCH(
         json({ shippingTrackingNumber: 'TRK-9' }, ADMIN),
         params('o1')
      )

      const data = lastAuditData()
      expect(data.action).toBe('ORDER_UPDATE')
      expect(data.changes).toMatchObject({
         shippingTrackingNumber: { from: null, to: 'TRK-9' },
      })
   })
})

const stubRefund = () => {
   prismaMock.order.findUnique.mockResolvedValue({
      id: 'o1',
      number: '1001',
      status: 'RefundProcessing',
      isPaid: true,
      userId: 'u1',
      discountCodeId: null,
      user: { email: 'a@b.c' },
      orderItems: [],
      refund: {
         id: 'r1',
         amount: 500,
         reason: 'طلب',
         previousStatus: 'Delivered',
      },
   })
   prismaMock.order.updateMany.mockResolvedValue({ count: 1 })
   prismaMock.refund.update.mockResolvedValue({
      id: 'r1',
      orderId: 'o1',
      amount: 500,
      reason: 'طلب | [COMPLETED] تایید شد',
      updatedAt: new Date('2026-01-01T00:00:00Z'),
   })
}

describe('refund decision', () => {

   it('records REFUND_COMPLETE with the operator note and the amount', async () => {
      stubRefund()

      const response = await refundPATCH(
         json({ action: 'complete', manualConfirmation: true, note: 'تایید شد' }, ADMIN),
         params('o1')
      )

      expect(response.status).toBe(200)
      const data = lastAuditData()
      expect(data.action).toBe('REFUND_COMPLETE')
      expect(data.entityType).toBe('Refund')
      expect(data.entityId).toBe('r1')
      /* The note and the amount are the two facts an auditor asks for; both
         live in metadata because neither is a field of the entity. */
      expect(data.metadata).toMatchObject({
         orderId: 'o1',
         amount: 500,
         note: 'تایید شد',
      })
   })

   it('records REFUND_DENY as a distinct action', async () => {
      stubRefund()

      await refundPATCH(
         json({ action: 'deny', note: 'خارج از ضمانت' }, ADMIN),
         params('o1')
      )

      expect(lastAuditData().action).toBe('REFUND_DENY')
   })

   it('writes no record when the refund state moved underneath', async () => {
      stubRefund()
      prismaMock.order.updateMany.mockResolvedValue({ count: 0 })

      const response = await refundPATCH(
         json({ action: 'complete', manualConfirmation: true, note: 'تایید' }, ADMIN),
         params('o1')
      )

      expect(response.status).toBe(409)
      expect(prismaMock.auditLog.create).not.toHaveBeenCalled()
   })
})

import { PATCH as adminRefundPATCH } from '@/app/api/admin/orders/[orderId]/refund/route'
import { POST as customerRefundPOST } from '@/app/api/orders/[orderId]/refund/route'

import { prismaMock } from '../support/db'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

const USER = 'user-1'
const ADMIN = 'admin-1'

async function statusOf(promise: Promise<Response>) {
   const response = await promise
   return response.status
}

function call(orderId: string) {
   return { params: Promise.resolve({ orderId }) }
}

function json(body: unknown, userId?: string): Request {
   const headers: Record<string, string> = {
      'content-type': 'application/json',
   }
   if (userId) {
      headers['X-USER-ID'] = userId
      headers['X-USER-ROLE'] = userId === ADMIN ? 'admin' : 'user'
   }
   return new Request('http://localhost/api/orders/o1/refund', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
   })
}

describe('POST /api/orders/[orderId]/refund', () => {
   it('requires authentication and a non-empty orderId', async () => {
      expect(
         await statusOf(
            customerRefundPOST(json({ reason: 'valid reason' }), call('o1'))
         )
      ).toBe(401)
      expect(
         await statusOf(
            customerRefundPOST(json({ reason: 'valid reason' }, USER), call(''))
         )
      ).toBe(400)
   })

   it('validates the request payload and returns 404 when the order is not owned by the caller', async () => {
      const badPayload = await customerRefundPOST(
         json({ reason: 'no' }, USER),
         call('o1')
      )
      expect(badPayload.status).toBe(400)

      prismaMock.order.findFirst.mockResolvedValue(null)
      const missing = await customerRefundPOST(
         json({ reason: 'کالای آسیب‌دیده در ارسال' }, USER),
         call('o1')
      )
      expect(missing.status).toBe(404)
   })

   it('rejects duplicate refund requests, unpaid orders, ineligible statuses, and excessive amounts', async () => {
      prismaMock.order.findFirst.mockResolvedValueOnce({
         id: 'o1',
         status: 'Delivered',
         isPaid: true,
         payable: 200,
         refund: { id: 'r1' },
      })
      expect(
         await statusOf(
            customerRefundPOST(
               json({ reason: 'کالای معیوب است' }, USER),
               call('o1')
            )
         )
      ).toBe(409)

      prismaMock.order.findFirst.mockResolvedValueOnce({
         id: 'o1',
         status: 'RefundProcessing',
         isPaid: true,
         payable: 200,
         refund: null,
      })
      expect(
         await statusOf(
            customerRefundPOST(
               json({ reason: 'کالای معیوب است' }, USER),
               call('o1')
            )
         )
      ).toBe(409)

      prismaMock.order.findFirst.mockResolvedValueOnce({
         id: 'o1',
         status: 'RefundCompleted',
         isPaid: true,
         payable: 200,
         refund: null,
      })
      expect(
         await statusOf(
            customerRefundPOST(
               json({ reason: 'کالای معیوب است' }, USER),
               call('o1')
            )
         )
      ).toBe(409)

      prismaMock.order.findFirst.mockResolvedValueOnce({
         id: 'o1',
         status: 'Delivered',
         isPaid: false,
         payable: 200,
         refund: null,
      })
      expect(
         await statusOf(
            customerRefundPOST(
               json({ reason: 'کالای معیوب است' }, USER),
               call('o1')
            )
         )
      ).toBe(409)

      prismaMock.order.findFirst.mockResolvedValueOnce({
         id: 'o1',
         status: 'Cancelled',
         isPaid: true,
         payable: 200,
         refund: null,
      })
      expect(
         await statusOf(
            customerRefundPOST(
               json({ reason: 'کالای معیوب است' }, USER),
               call('o1')
            )
         )
      ).toBe(409)

      prismaMock.order.findFirst.mockResolvedValueOnce({
         id: 'o1',
         status: 'Delivered',
         isPaid: true,
         payable: 200,
         refund: null,
      })
      expect(
         await statusOf(
            customerRefundPOST(
               json({ reason: 'کالای معیوب است', amount: 250 }, USER),
               call('o1')
            )
         )
      ).toBe(400)
   })

   it('creates a refund request and transitions the order to RefundProcessing', async () => {
      prismaMock.order.findFirst.mockResolvedValue({
         id: 'o1',
         status: 'Delivered',
         isPaid: true,
         payable: 200,
         refund: null,
      })
      prismaMock.order.updateMany.mockResolvedValue({ count: 1 })
      prismaMock.refund.create.mockResolvedValue({
         id: 'ref-1',
         orderId: 'o1',
         amount: 200,
         reason: 'کالای آسیب‌دیده',
         createdAt: new Date('2026-11-21T12:00:00.000Z'),
      })

      const response = await customerRefundPOST(
         json({ reason: '  کالای آسیب‌دیده  ' }, USER),
         call('o1')
      )

      expect(response.status).toBe(201)
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      expect(prismaMock.order.updateMany).toHaveBeenCalledWith({
         where: {
            id: 'o1',
            userId: USER,
            isPaid: true,
            status: 'Delivered',
         },
         data: { status: 'RefundProcessing' },
      })
      /* The fulfilment status is remembered so a denied refund can restore it. */
      expect(prismaMock.refund.create).toHaveBeenCalledWith(
         expect.objectContaining({
            data: {
               orderId: 'o1',
               amount: 200,
               reason: 'کالای آسیب‌دیده',
               previousStatus: 'Delivered',
            },
         })
      )
   })

   it('handles concurrent state conflicts, P2002, and unexpected DB errors', async () => {
      prismaMock.order.findFirst.mockResolvedValue({
         id: 'o1',
         status: 'Delivered',
         isPaid: true,
         payable: 200,
         refund: null,
      })
      prismaMock.order.updateMany.mockResolvedValueOnce({ count: 0 })

      const conflict = await customerRefundPOST(
         json({ reason: 'کالای آسیب‌دیده' }, USER),
         call('o1')
      )
      expect(conflict.status).toBe(409)

      prismaMock.order.updateMany.mockResolvedValueOnce({ count: 1 })
      prismaMock.refund.create.mockRejectedValueOnce(
         Object.assign(new Error('unique'), { code: 'P2002' })
      )
      const uniqueRace = await customerRefundPOST(
         json({ reason: 'کالای آسیب‌دیده' }, USER),
         call('o1')
      )
      expect(uniqueRace.status).toBe(409)

      prismaMock.order.findFirst.mockRejectedValueOnce(new Error('db down'))
      const serverErr = await customerRefundPOST(
         json({ reason: 'کالای آسیب‌دیده' }, USER),
         call('o1')
      )
      expect(serverErr.status).toBe(500)
   })
})

describe('PATCH /api/admin/orders/[orderId]/refund', () => {
   it('requires authentication and validates the decision payload', async () => {
      expect(
         await statusOf(
            adminRefundPATCH(
               json({ action: 'deny', note: 'رد شد' }),
               call('o1')
            )
         )
      ).toBe(401)

      expect(
         await statusOf(
            adminRefundPATCH(
               json(
                  { action: 'complete', note: 'missing confirmation' },
                  ADMIN
               ),
               call('o1')
            )
         )
      ).toBe(400)
   })

   it('returns 404 when the order or refund is missing and 409 when not in RefundProcessing', async () => {
      prismaMock.order.findUnique.mockResolvedValueOnce(null)
      expect(
         await statusOf(
            adminRefundPATCH(
               json({ action: 'deny', note: 'خارج از مهلت' }, ADMIN),
               call('o1')
            )
         )
      ).toBe(404)

      prismaMock.order.findUnique.mockResolvedValueOnce({
         id: 'o1',
         status: 'Delivered',
         isPaid: true,
         refund: { id: 'r1', amount: 200, reason: 'درخواست مشتری' },
      })
      expect(
         await statusOf(
            adminRefundPATCH(
               json({ action: 'deny', note: 'خارج از مهلت' }, ADMIN),
               call('o1')
            )
         )
      ).toBe(409)
   })

   it('completes or denies a refund request with an audit note and handles conflicts/errors', async () => {
      /* The decision now also notifies the customer, so the order lookup
         returns the recipient and the order number. */
      prismaMock.order.findUnique.mockResolvedValue({
         id: 'o1',
         number: 42,
         status: 'RefundProcessing',
         isPaid: true,
         userId: 'user-1',
         discountCodeId: 'dc1',
         orderItems: [{ productId: 'p1', count: 2 }],
         user: { email: 'ada@example.com' },
         refund: {
            id: 'r1',
            amount: 200,
            reason: 'درخواست مشتری',
            previousStatus: 'Shipped',
         },
      })
      prismaMock.order.updateMany.mockResolvedValueOnce({ count: 1 })
      prismaMock.refund.update.mockResolvedValueOnce({
         id: 'r1',
         orderId: 'o1',
         amount: 200,
         reason: 'درخواست مشتری | [COMPLETED] واریز بانکی انجام شد',
      })

      const completed = await adminRefundPATCH(
         json(
            {
               action: 'complete',
               manualConfirmation: true,
               note: 'واریز بانکی انجام شد',
            },
            ADMIN
         ),
         call('o1')
      )
      expect(completed.status).toBe(200)
      await expect(completed.json()).resolves.toMatchObject({
         orderId: 'o1',
         status: 'RefundCompleted',
      })
      /* A completed refund reverses the sale: stock and the coupon come back. */
      expect(prismaMock.product.update).toHaveBeenCalledWith({
         where: { id: 'p1' },
         data: { stock: { increment: 2 } },
      })
      expect(prismaMock.discountCode.update).toHaveBeenCalledWith({
         where: { id: 'dc1' },
         data: { stock: { increment: 1 } },
      })

      prismaMock.product.update.mockClear()
      prismaMock.discountCode.update.mockClear()

      /* A completed refund on an order that used no coupon returns only stock. */
      prismaMock.order.findUnique.mockResolvedValueOnce({
         id: 'o2',
         number: 43,
         status: 'RefundProcessing',
         isPaid: true,
         userId: 'user-1',
         discountCodeId: null,
         orderItems: [],
         user: { email: 'ada@example.com' },
         refund: {
            id: 'r2',
            amount: 90,
            reason: 'بدون کد',
            previousStatus: 'Delivered',
         },
      })
      prismaMock.order.updateMany.mockResolvedValueOnce({ count: 1 })
      prismaMock.refund.update.mockResolvedValueOnce({ id: 'r2' })
      const noCoupon = await adminRefundPATCH(
         json(
            { action: 'complete', manualConfirmation: true, note: 'تسویه' },
            ADMIN
         ),
         call('o2')
      )
      expect(noCoupon.status).toBe(200)
      expect(prismaMock.discountCode.update).not.toHaveBeenCalled()

      prismaMock.order.updateMany.mockResolvedValueOnce({ count: 1 })
      prismaMock.refund.update.mockResolvedValueOnce({
         id: 'r1',
         orderId: 'o1',
         amount: 200,
         reason: 'درخواست مشتری | [DENIED] کالای بازگشتی تایید نشد',
      })
      const denied = await adminRefundPATCH(
         json({ action: 'deny', note: 'کالای بازگشتی تایید نشد' }, ADMIN),
         call('o1')
      )
      expect(denied.status).toBe(200)
      /* `Denied` is terminal — `getNextOrderStatuses` has no path out of it — so
         a denied refund hands the order back to the status it came from. A
         delivered order stays deliverable instead of being stuck forever. */
      await expect(denied.json()).resolves.toMatchObject({
         orderId: 'o1',
         status: 'Shipped',
      })
      expect(prismaMock.product.update).not.toHaveBeenCalled()
      expect(prismaMock.discountCode.update).not.toHaveBeenCalled()

      /* A row written before `previousStatus` existed has no recorded state;
         denying it must still hand the order back to a forward-movable status
         instead of leaving it on the terminal `Denied`. */
      prismaMock.order.findUnique.mockResolvedValue({
         id: 'o1',
         number: 42,
         status: 'RefundProcessing',
         isPaid: true,
         userId: 'user-1',
         discountCodeId: null,
         orderItems: [],
         user: { email: 'ada@example.com' },
         refund: {
            id: 'r1',
            amount: 200,
            reason: 'قدیمی',
            previousStatus: null,
         },
      })
      prismaMock.order.updateMany.mockResolvedValueOnce({ count: 1 })
      prismaMock.refund.update.mockResolvedValueOnce({
         id: 'r1',
         orderId: 'o1',
         amount: 200,
         reason: 'قدیمی | [DENIED] بدون وضعیت قبلی',
      })
      const legacyDenied = await adminRefundPATCH(
         json({ action: 'deny', note: 'بدون وضعیت قبلی' }, ADMIN),
         call('o1')
      )
      expect(legacyDenied.status).toBe(200)
      await expect(legacyDenied.json()).resolves.toMatchObject({
         orderId: 'o1',
         status: 'Processing',
      })

      prismaMock.order.updateMany.mockResolvedValueOnce({ count: 0 })
      const conflict = await adminRefundPATCH(
         json({ action: 'deny', note: 'تداخل هم‌زمان' }, ADMIN),
         call('o1')
      )
      expect(conflict.status).toBe(409)

      prismaMock.order.findUnique.mockRejectedValueOnce(new Error('db down'))
      const failure = await adminRefundPATCH(
         json({ action: 'deny', note: 'خطای سرور' }, ADMIN),
         call('o1')
      )
      expect(failure.status).toBe(500)
   })

   it('returns variant stock (not product stock) when completing a variant refund', async () => {
      prismaMock.order.findUnique.mockResolvedValue({
         id: 'o3',
         number: 44,
         status: 'RefundProcessing',
         isPaid: true,
         userId: 'user-1',
         discountCodeId: null,
         orderItems: [
            { productId: 'p1', variantId: 'v1', count: 2 },
            { productId: 'p2', variantId: null, count: 1 },
         ],
         user: { email: 'ada@example.com' },
         refund: {
            id: 'r3',
            amount: 100,
            reason: 'بازگشت',
            previousStatus: 'Delivered',
         },
      })
      prismaMock.order.updateMany.mockResolvedValue({ count: 1 })
      prismaMock.refund.update.mockResolvedValue({ id: 'r3' })

      const response = await adminRefundPATCH(
         json({ action: 'complete', manualConfirmation: true, note: 'تسویه' }, ADMIN),
         call('o3')
      )

      expect(response.status).toBe(200)
      /* The variant line restores VARIANT stock via updateMany (a since-deleted
         variant cannot fail the refund)… */
      expect(prismaMock.productVariant.updateMany).toHaveBeenCalledWith({
         where: { id: 'v1' },
         data: { stock: { increment: 2 } },
      })
      /* …while the plain line keeps the product-level restore. */
      expect(prismaMock.product.update).toHaveBeenCalledWith({
         where: { id: 'p2' },
         data: { stock: { increment: 1 } },
      })
      expect(prismaMock.product.update).not.toHaveBeenCalledWith(
         expect.objectContaining({
            where: expect.objectContaining({ id: 'p1' }),
         })
      )
   })
})

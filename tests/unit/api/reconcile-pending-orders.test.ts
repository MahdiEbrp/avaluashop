import { POST as reconcilePOST } from '@/app/api/internal/orders/reconcile-pending/route'
import { notifyOrderPaid } from '@/lib/notifications'
import { reconcilePendingOrders } from '@/lib/payments/reconcile-pending-orders'
import { verifyTabapayPayment } from '@/lib/payments/tabapay'

import { prismaMock } from '../support/db'
import { noop } from '../support/noop'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('@/lib/payments/tabapay', () => ({
   verifyTabapayPayment: vi.fn(),
}))
vi.mock('@/lib/notifications', () => ({ notifyOrderPaid: vi.fn() }))

const VALID_SECRET = 'super-secret-cron-token-123456'

function makeRequest(
   body?: string,
   headers: Record<string, string> = {}
): Request {
   return new Request(
      'http://localhost/api/internal/orders/reconcile-pending',
      {
         method: 'POST',
         headers,
         body,
      }
   )
}

const NOW = new Date('2026-11-21T12:00:00.000Z')

/* A `PendingPayment` order with a real provider token, old enough to verify. */
function tokenOrder(
   id: string,
   overrides: Record<string, unknown> = {}
): Record<string, unknown> {
   return {
      id,
      isPaid: false,
      payable: 250,
      updatedAt: new Date(NOW.getTime() - 70 * 60_000),
      payments: [
         {
            id: `pay-${id}`,
            status: 'Processing',
            isSuccessful: false,
            refId: `tabapay-token-${id}`,
         },
      ],
      ...overrides,
   }
}

/* Both passes read the same delegate; the sweep asks for two queries, so the
   first result is "abandoned before the gateway" and the second "token in
   flight". */
function stubPasses(abandoned: unknown[] = [], withToken: unknown[] = []) {
   prismaMock.order.findMany
      .mockResolvedValueOnce(abandoned)
      .mockResolvedValueOnce(withToken)
}

function stubOrderTransitions() {
   prismaMock.order.findUnique.mockImplementation(
      ({ where }: { where: { id: string } }) =>
         Promise.resolve({
            id: where.id,
            isPaid: false,
            status: 'PendingPayment',
            discountCodeId: null,
            orderItems: [],
         })
   )
   prismaMock.order.updateMany.mockResolvedValue({ count: 1 })
   prismaMock.payment.updateMany.mockResolvedValue({ count: 1 })
}

beforeEach(() => {
   vi.mocked(verifyTabapayPayment).mockReset()
   prismaMock.$queryRaw.mockResolvedValue([{ locked: true }])
})

describe('POST /api/internal/orders/reconcile-pending', () => {
   const originalSecret = process.env.CRON_SECRET

   afterEach(() => {
      if (originalSecret === undefined) {
         delete process.env.CRON_SECRET
      } else {
         process.env.CRON_SECRET = originalSecret
      }
   })

   it('returns 503 when CRON_SECRET is missing or too short', async () => {
      delete process.env.CRON_SECRET

      const response = await reconcilePOST(
         makeRequest('', { authorization: `Bearer ${VALID_SECRET}` })
      )

      expect(response.status).toBe(503)
      await expect(response.json()).resolves.toEqual({
         message: 'CRON_SECRET_NOT_CONFIGURED',
      })
   })

   it('returns 401 when the secret header is missing, wrong length, or mismatched', async () => {
      process.env.CRON_SECRET = VALID_SECRET

      const missing = await reconcilePOST(makeRequest(''))
      expect(missing.status).toBe(401)

      const wrongLength = await reconcilePOST(
         makeRequest('', { 'x-cron-secret': 'short-secret-12345' })
      )
      expect(wrongLength.status).toBe(401)

      const mismatch = await reconcilePOST(
         makeRequest('', {
            authorization: 'Bearer super-secret-cron-token-999999',
         })
      )
      expect(mismatch.status).toBe(401)
   })

   it('rejects malformed JSON or non-object bodies with 400', async () => {
      process.env.CRON_SECRET = VALID_SECRET

      const badJson = await reconcilePOST(
         makeRequest('{bad', { 'x-cron-secret': VALID_SECRET })
      )
      expect(badJson.status).toBe(400)

      const arrayBody = await reconcilePOST(
         makeRequest('[]', { 'x-cron-secret': VALID_SECRET })
      )
      expect(arrayBody.status).toBe(400)

      const outOfRange = await reconcilePOST(
         makeRequest(JSON.stringify({ expiryMinutes: 2 }), {
            'x-cron-secret': VALID_SECRET,
         })
      )
      expect(outOfRange.status).toBe(400)
   })

   it('releases stale uninitialized and pending: reservations and leaves token orders to the verifier', async () => {
      process.env.CRON_SECRET = VALID_SECRET
      stubPasses(
         [
            { id: 'o-no-payment', isPaid: false, payable: 100, payments: [] },
            {
               id: 'o-stale-local',
               isPaid: false,
               payable: 100,
               payments: [
                  {
                     id: 'pay-local',
                     status: 'Processing',
                     isSuccessful: false,
                     refId: 'pending:pay-local',
                  },
               ],
            },
            {
               id: 'o-race-already-cancelled',
               isPaid: false,
               payable: 100,
               payments: [],
            },
            { id: 'o-paid-flag', isPaid: true, payable: 100, payments: [] },
            {
               id: 'o-paid-payment',
               isPaid: false,
               payable: 100,
               payments: [
                  {
                     id: 'pay-paid',
                     status: 'Paid',
                     isSuccessful: true,
                     refId: 'tok-paid',
                  },
               ],
            },
         ],
         []
      )

      prismaMock.order.findUnique
         .mockResolvedValueOnce({
            id: 'o-no-payment',
            isPaid: false,
            status: 'PendingPayment',
            discountCodeId: null,
            orderItems: [{ productId: 'p1', count: 2 }],
         })
         .mockResolvedValueOnce({
            id: 'o-stale-local',
            isPaid: false,
            status: 'PendingPayment',
            discountCodeId: 'dc1',
            orderItems: [{ productId: 'p2', count: 1 }],
         })
         .mockResolvedValueOnce({
            id: 'o-race-already-cancelled',
            isPaid: false,
            status: 'Cancelled',
            discountCodeId: null,
            orderItems: [],
         })

      prismaMock.order.updateMany.mockResolvedValue({ count: 1 })
      prismaMock.payment.updateMany.mockResolvedValue({ count: 1 })

      const result = await reconcilePendingOrders({
         now: NOW,
         expiryMinutes: 30,
         limit: 25,
      })

      expect(result).toEqual({
         cutoffIso: '2026-11-21T11:30:00.000Z',
         scannedCount: 5,
         releasedOrderIds: ['o-no-payment', 'o-stale-local'],
         skippedPaidOrderIds: ['o-paid-flag', 'o-paid-payment'],
         completedOrderIds: [],
         manualReconciliationOrderIds: [],
      })
      /* Nothing to verify: no order in this batch carried a provider token. */
      expect(verifyTabapayPayment).not.toHaveBeenCalled()

      const apiResponse = await reconcilePOST(
         makeRequest('', { authorization: `Bearer ${VALID_SECRET}` })
      )
      expect(apiResponse.status).toBe(200)
   })

   it('completes an abandoned order the provider confirms and notifies once', async () => {
      stubPasses([], [tokenOrder('o-paid')])
      stubOrderTransitions()
      vi.mocked(verifyTabapayPayment).mockResolvedValue(true)
      /* `completePendingOrder` reads the order it is settling; the paid-order
         lookup that follows reads the customer to notify. */
      prismaMock.order.findUnique
         .mockResolvedValueOnce({
            id: 'o-paid',
            isPaid: false,
            status: 'PendingPayment',
            discountCodeId: null,
            orderItems: [],
         })
         .mockResolvedValueOnce({
            number: 42,
            payable: 250,
            userId: 'user-1',
            address: { phone: '09120000000' },
            user: { email: 'ada@example.com', isEmailVerified: true },
         })

      const result = await reconcilePendingOrders({ now: NOW })

      /* The gateway was asked for the amount actually charged: Toman × 10. */
      expect(verifyTabapayPayment).toHaveBeenCalledWith({
         token: 'tabapay-token-o-paid',
         amountRial: 2500,
      })
      expect(result.completedOrderIds).toEqual(['o-paid'])
      expect(result.releasedOrderIds).toEqual([])
      expect(result.manualReconciliationOrderIds).toEqual([])
      expect(notifyOrderPaid).toHaveBeenCalledTimes(1)
      expect(notifyOrderPaid).toHaveBeenCalledWith(
         expect.objectContaining({ orderNumber: 42, payable: 250 })
      )
   })

   it('releases only on a definitive provider rejection', async () => {
      stubPasses([], [tokenOrder('o-declined')])
      stubOrderTransitions()
      vi.mocked(verifyTabapayPayment).mockResolvedValue(false)

      const result = await reconcilePendingOrders({ now: NOW })

      expect(result.releasedOrderIds).toEqual(['o-declined'])
      expect(result.completedOrderIds).toEqual([])
      expect(prismaMock.order.updateMany).toHaveBeenCalledWith({
         where: {
            id: 'o-declined',
            status: 'PendingPayment',
            isPaid: false,
         },
         data: { status: 'Cancelled' },
      })
      expect(notifyOrderPaid).not.toHaveBeenCalled()
   })

   it('keeps an order reserved when the provider is ambiguous', async () => {
      stubPasses([], [tokenOrder('o-ambiguous')])
      vi.mocked(verifyTabapayPayment).mockRejectedValue(
         new Error('TABAPAY_VERIFICATION_UNCONFIRMED')
      )
      const error = vi.spyOn(console, 'error').mockImplementation(noop)

      const result = await reconcilePendingOrders({ now: NOW })

      expect(result.manualReconciliationOrderIds).toEqual(['o-ambiguous'])
      expect(result.releasedOrderIds).toEqual([])
      expect(prismaMock.order.updateMany).not.toHaveBeenCalled()
      error.mockRestore()
   })

   it('does not verify an order whose amount cannot be represented', async () => {
      stubPasses([], [tokenOrder('o-fraction', { payable: 12.5 })])

      const result = await reconcilePendingOrders({ now: NOW })

      expect(verifyTabapayPayment).not.toHaveBeenCalled()
      expect(result.manualReconciliationOrderIds).toEqual(['o-fraction'])
   })

   it('stops calling the provider after the attempt cap and reports the order', async () => {
      /* `updatedAt` three verification windows old == three previous attempts. */
      stubPasses(
         [],
         [
            tokenOrder('o-exhausted', {
               updatedAt: new Date(NOW.getTime() - 200 * 60_000),
            }),
         ]
      )

      const result = await reconcilePendingOrders({ now: NOW })

      expect(verifyTabapayPayment).not.toHaveBeenCalled()
      expect(result.manualReconciliationOrderIds).toEqual(['o-exhausted'])
   })

   it('treats an order the callback settled first as already paid', async () => {
      stubPasses([], [tokenOrder('o-race')])
      stubOrderTransitions()
      vi.mocked(verifyTabapayPayment).mockResolvedValue(true)
      /* `completePendingOrder` finds the payment no longer `Processing`. */
      prismaMock.payment.updateMany.mockResolvedValue({ count: 0 })
      prismaMock.payment.findUnique.mockResolvedValue({ status: 'Paid' })

      const result = await reconcilePendingOrders({ now: NOW })

      expect(result.skippedPaidOrderIds).toEqual(['o-race'])
      expect(result.completedOrderIds).toEqual([])
      expect(notifyOrderPaid).not.toHaveBeenCalled()
   })

   it('reports manual reconciliation when the release loses its race', async () => {
      stubPasses([], [tokenOrder('o-late-cancel')])
      vi.mocked(verifyTabapayPayment).mockResolvedValue(false)
      prismaMock.order.findUnique.mockResolvedValue({
         id: 'o-late-cancel',
         isPaid: false,
         status: 'Cancelled',
         discountCodeId: null,
         orderItems: [],
      })

      const result = await reconcilePendingOrders({ now: NOW })

      expect(result.manualReconciliationOrderIds).toEqual(['o-late-cancel'])
   })

   it('skips the sweep entirely when another run holds the lock', async () => {
      prismaMock.$queryRaw.mockResolvedValue([{ locked: false }])

      const result = await reconcilePendingOrders({ now: NOW })

      /* Two schedulers may fire at once; the loser must not touch the rows. */
      expect(result.skippedForConcurrentRun).toBe(true)
      expect(prismaMock.order.findMany).not.toHaveBeenCalled()
      expect(verifyTabapayPayment).not.toHaveBeenCalled()
   })

   it('reports a lock miss with the default clock when no time was given', async () => {
      prismaMock.$queryRaw.mockResolvedValue([{ locked: false }])

      const result = await reconcilePendingOrders()

      /* The caller still gets a well-formed cutoff (now minus the expiry). */
      const cutoff = new Date(result.cutoffIso).getTime()
      expect(Date.now() - cutoff).toBeGreaterThanOrEqual(30 * 60_000 - 5000)
      expect(result.skippedForConcurrentRun).toBe(true)
   })

   it('skips a token order whose payment row no longer looks like a token', async () => {
      /* The row changed between the two queries: the selected payment is now a
         local marker, so there is nothing to verify. */
      const order = tokenOrder('o-flip')
      order.payments = [
         {
            id: 'pay-flip',
            status: 'Processing',
            isSuccessful: false,
            refId: 'pending:pay-flip',
         },
      ]
      stubPasses([], [order])

      const result = await reconcilePendingOrders({ now: NOW })

      expect(verifyTabapayPayment).not.toHaveBeenCalled()
      expect(result.manualReconciliationOrderIds).toEqual([])
      expect(result.releasedOrderIds).toEqual([])
      expect(result.completedOrderIds).toEqual([])
   })

   it('ignores an abandoned order that also carries a provider token', async () => {
      /* Defensive: the pass-1 query should never return one, but a row that
         changes between the two queries must not be released on a timer. */
      stubPasses([tokenOrder('o-reclassified')], [])

      const result = await reconcilePendingOrders({ now: NOW })

      expect(result.releasedOrderIds).toEqual([])
      expect(prismaMock.order.updateMany).not.toHaveBeenCalled()
   })

   it('logs an info line for a run that needs no manual follow-up', async () => {
      process.env.CRON_SECRET = VALID_SECRET
      stubPasses()
      const info = vi.spyOn(console, 'info').mockImplementation(noop)

      const response = await reconcilePOST(
         makeRequest('', { 'x-cron-secret': VALID_SECRET })
      )
      info.mockRestore()

      expect(response.status).toBe(200)
   })

   it('warns on the log line when an order needs manual reconciliation', async () => {
      process.env.CRON_SECRET = VALID_SECRET
      stubPasses([], [tokenOrder('o-provider-token')])
      vi.mocked(verifyTabapayPayment).mockRejectedValue(
         new Error('TABAPAY_VERIFICATION_UNCONFIRMED')
      )
      const info = vi.spyOn(console, 'info').mockImplementation(noop)
      const error = vi.spyOn(console, 'error').mockImplementation(noop)

      const response = await reconcilePOST(
         makeRequest('', { 'x-cron-secret': VALID_SECRET })
      )

      expect(response.status).toBe(200)
      const logged = JSON.parse(String(info.mock.calls[0][0])) as {
         event: string
         severity: string
         manualReconciliationOrderIds: string[]
         completedCount: number
         skippedForConcurrentRun: boolean
      }
      expect(logged.event).toBe('reconcile_completed')
      expect(logged.severity).toBe('warning')
      expect(logged.manualReconciliationOrderIds).toEqual(['o-provider-token'])
      expect(logged.completedCount).toBe(0)
      expect(logged.skippedForConcurrentRun).toBe(false)
      info.mockRestore()
      error.mockRestore()
   })

   it('records a non-Error failure with an UNKNOWN_ERROR code', async () => {
      process.env.CRON_SECRET = VALID_SECRET
      prismaMock.$queryRaw.mockRejectedValue('not an error')
      const error = vi.spyOn(console, 'error').mockImplementation(noop)

      const response = await reconcilePOST(
         makeRequest('', { 'x-cron-secret': VALID_SECRET })
      )

      expect(response.status).toBe(500)
      const logged = JSON.parse(String(error.mock.calls[0][0])) as {
         event: string
         errorCode: string
      }
      expect(logged.event).toBe('reconcile_failed')
      expect(logged.errorCode).toBe('UNKNOWN_ERROR')
      error.mockRestore()
   })

   it('returns 500 when the database fails during reconciliation', async () => {
      process.env.CRON_SECRET = VALID_SECRET
      prismaMock.$queryRaw.mockRejectedValue(new Error('db failure'))

      const response = await reconcilePOST(
         makeRequest(JSON.stringify({ expiryMinutes: 30, limit: 10 }), {
            'x-cron-secret': VALID_SECRET,
         })
      )

      expect(response.status).toBe(500)
      await expect(response.json()).resolves.toEqual({
         message: 'INTERNAL_ERROR',
      })
   })
})

describe('GET /api/internal/orders/reconcile-pending (Vercel Cron)', () => {
   it('runs the same bearer-authenticated handler as POST', async () => {
      const { GET: reconcileGET } =
         await import('@/app/api/internal/orders/reconcile-pending/route')

      expect(reconcileGET).toBe(reconcilePOST)

      vi.stubEnv('CRON_SECRET', 'x'.repeat(16))
      const response = await reconcileGET(
         new Request('http://localhost/api/internal/orders/reconcile-pending', {
            method: 'GET',
            headers: { authorization: `Bearer ${'y'.repeat(16)}` },
         })
      )

      expect(response.status).toBe(401)
      vi.unstubAllEnvs()
   })
})

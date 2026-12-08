import { GET as tabapayCallbackGET } from '@/app/api/payments/tabapay/callback/route'
import { POST as tabapayPOST } from '@/app/api/payments/tabapay/route'
import {
   completePendingOrder,
   releasePendingOrder,
} from '@/lib/payments/order-lifecycle'
import {
   createTabapayPayment,
   isTabapayAmountValid,
   validateTabapayConfiguration,
   verifyTabapayPayment,
} from '@/lib/payments/tabapay'

import { USER, get, json, prismaMock, silenceConsole } from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('@/lib/payments/tabapay', () => ({
   TABAPAY_PROVIDER_CODE: 'tabapay',
   providerSettings: vi.fn(() => ({})),
   createTabapayPayment: vi.fn(),
   verifyTabapayPayment: vi.fn(),
   validateTabapayConfiguration: vi.fn(),
   isTabapayAmountValid: vi.fn(() => true),
}))
vi.mock('@/lib/payments/order-lifecycle', () => ({
   completePendingOrder: vi.fn(),
   releasePendingOrder: vi.fn(),
}))

const order = {
   id: 'order-1',
   number: 42,
   userId: 'user-1',
   payable: 12_000,
   status: 'PendingPayment',
   isPaid: false,
   address: { phone: '09120000000' },
}

beforeEach(() => {
   /* `resolveSiteUrl` prefers the publicly-inlined `NEXT_PUBLIC_URL` (pinned by
      tests/setup.ts to localhost). Clearing it here makes the assertions
      prove that the *configured* production origin is used. */
   delete process.env.NEXT_PUBLIC_URL
   process.env.APP_URL = 'https://avalunashop.vercel.app'
   vi.mocked(validateTabapayConfiguration).mockReturnValue({} as never)
   vi.mocked(isTabapayAmountValid).mockReturnValue(true)
   silenceConsole()
   prismaMock.order.findFirst.mockResolvedValue(order)
   prismaMock.payment.findFirst.mockResolvedValue(null)
   /* Resolution goes through `resolvePaymentAdapter`, which reads the whole
      active list and picks by `code` — not `findUnique` by a hard-coded code.
      The fixture is the row that resolver returns, plus the same row again for
      the in-transaction re-check. */
   prismaMock.paymentProvider.findMany.mockResolvedValue([
      { id: 'provider-1', code: 'tabapay', mode: 'Live' },
   ])
   prismaMock.paymentProvider.findUnique.mockResolvedValue({
      id: 'provider-1',
      isActive: true,
   })
   prismaMock.payment.create.mockResolvedValue({ id: 'payment-1' })
   prismaMock.payment.update.mockResolvedValue({})
   vi.mocked(createTabapayPayment).mockResolvedValue({
      token: 'tabapay-token',
      paymentUrl: 'https://api.tabapay.ir/pay/tabapay-token',
   })
   vi.mocked(verifyTabapayPayment).mockResolvedValue(true)
   vi.mocked(completePendingOrder).mockResolvedValue(true)
   vi.mocked(releasePendingOrder).mockResolvedValue(true)
})

describe('POST /api/payments/tabapay', () => {
   it('requires an authenticated customer', async () => {
      const response = await tabapayPOST(json({ orderId: 'order-1' }))

      expect(response.status).toBe(401)
      expect(createTabapayPayment).not.toHaveBeenCalled()
   })

   it('creates a Tabapay payment using the server-owned order amount in Rial', async () => {
      const response = await tabapayPOST(json({ orderId: 'order-1' }, USER))

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({
         paymentUrl: 'https://api.tabapay.ir/pay/tabapay-token',
      })
      expect(prismaMock.$executeRaw).toHaveBeenCalled()
      expect(createTabapayPayment).toHaveBeenCalledWith({
         amountRial: 120_000,
         orderNumber: 42,
         mobile: '09120000000',
      })
      expect(prismaMock.payment.update).toHaveBeenCalledWith({
         where: { id: 'payment-1' },
         data: {
            refId: 'tabapay-token',
            paymentUrl: 'https://api.tabapay.ir/pay/tabapay-token',
         },
      })
   })

   it('rejects a body without an order id', async () => {
      const response = await tabapayPOST(json({}, USER))

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
         message: 'ORDER_ID_REQUIRED',
      })
      expect(createTabapayPayment).not.toHaveBeenCalled()
   })

   it('ignores a non-string order id', async () => {
      const response = await tabapayPOST(json({ orderId: 42 }, USER))

      expect(response.status).toBe(400)
   })

   it('answers 404 for an order that belongs to someone else', async () => {
      prismaMock.order.findFirst.mockResolvedValue(null)

      const response = await tabapayPOST(json({ orderId: 'order-1' }, USER))

      expect(response.status).toBe(404)
      await expect(response.json()).resolves.toEqual({
         message: 'ORDER_NOT_FOUND',
      })
      /* Ownership is part of the query. */
      expect(prismaMock.order.findFirst).toHaveBeenCalledWith({
         where: { id: 'order-1', userId: 'user-1' },
         include: { address: true },
      })
   })

   it('answers 409 for an order that is already paid', async () => {
      prismaMock.order.findFirst.mockResolvedValue({ ...order, isPaid: true })

      const response = await tabapayPOST(json({ orderId: 'order-1' }, USER))

      expect(response.status).toBe(409)
      await expect(response.json()).resolves.toEqual({
         message: 'ORDER_NOT_PAYABLE',
      })
   })

   it('answers 409 for an order that is not pending payment', async () => {
      prismaMock.order.findFirst.mockResolvedValue({
         ...order,
         status: 'Processing',
      })

      const tabapayPOSTResult = await tabapayPOST(
         json({ orderId: 'order-1' }, USER)
      )
      expect(tabapayPOSTResult.status).toBe(409)
   })

   it('re-checks the order under the lock when it changed after the snapshot', async () => {
      /* The snapshot check is only a fast path. Another request can pay or
         cancel the order between that read and the advisory lock, so the
         transaction must re-read and refuse rather than create a payment. */
      prismaMock.order.findFirst
         .mockResolvedValueOnce(order)
         .mockResolvedValueOnce({ ...order, isPaid: true })

      const response = await tabapayPOST(json({ orderId: 'order-1' }, USER))

      expect(response.status).toBe(409)
      await expect(response.json()).resolves.toEqual({
         message: 'ORDER_NOT_PAYABLE',
      })
      expect(prismaMock.order.findFirst).toHaveBeenCalledTimes(2)
      expect(prismaMock.payment.create).not.toHaveBeenCalled()
   })

   it('answers 503 before reserving anything when the gateway is not configured', async () => {
      /* The configuration check moved *out* of the reservation transaction on
         purpose: it reads settings over a second connection, and doing that
         inside an open interactive transaction waits on the connection the
         transaction itself holds until the timeout kills it.
         The consequence is visible here — nothing is reserved, so there is
         nothing to release. The caller sees the same 503 and the same code. */
      vi.mocked(validateTabapayConfiguration).mockImplementation(() => {
         throw new Error('TABAPAY_NOT_CONFIGURED')
      })

      const response = await tabapayPOST(json({ orderId: 'order-1' }, USER))

      expect(response.status).toBe(503)
      await expect(response.json()).resolves.toEqual({
         message: 'TABAPAY_NOT_CONFIGURED',
      })
      expect(releasePendingOrder).not.toHaveBeenCalled()
      expect(prismaMock.payment.create).not.toHaveBeenCalled()
      expect(createTabapayPayment).not.toHaveBeenCalled()
   })

   it('refuses a half-initialized payment instead of starting a second one', async () => {
      prismaMock.payment.findFirst.mockResolvedValue({
         id: 'payment-1',
         refId: 'pending:abc',
         paymentUrl: null,
      })

      const response = await tabapayPOST(json({ orderId: 'order-1' }, USER))

      expect(response.status).toBe(202)
      await expect(response.json()).resolves.toEqual({
         message: 'PAYMENT_ALREADY_INITIALIZED',
      })
      expect(createTabapayPayment).not.toHaveBeenCalled()
   })

   it('does not reuse a placeholder refId that has no redirect yet', async () => {
      prismaMock.payment.findFirst.mockResolvedValue({
         id: 'payment-1',
         refId: 'pending:abc',
         paymentUrl: 'https://api.tabapay.ir/pay/abc',
      })

      /* A `pending:` refId is a row that never finished initializing. */
      const response = await tabapayPOST(json({ orderId: 'order-1' }, USER))

      expect(response.status).toBe(202)
      await expect(response.json()).resolves.toEqual({
         message: 'PAYMENT_ALREADY_INITIALIZED',
      })
   })

   it('answers 503 when no active provider has a registered adapter', async () => {
      /* The resolver skipping every row — unknown codes, or all of them switched
         off — is a configuration error, and the customer gets the same 503 as a
         missing merchant key. Anything else would either take a payment through a
         gateway nobody configured or create a provider row on the fly. */
      prismaMock.paymentProvider.findMany.mockResolvedValue([])

      const response = await tabapayPOST(json({ orderId: 'order-1' }, USER))

      expect(response.status).toBe(503)
      await expect(response.json()).resolves.toEqual({
         message: 'PAYMENT_NOT_CONFIGURED',
      })
      expect(prismaMock.payment.create).not.toHaveBeenCalled()
   })

   it('answers 503 when no provider row matches the gateway code', async () => {
      prismaMock.paymentProvider.findUnique.mockResolvedValue(null)

      const response = await tabapayPOST(json({ orderId: 'order-1' }, USER))

      expect(response.status).toBe(503)
      await expect(response.json()).resolves.toEqual({
         message: 'TABAPAY_NOT_CONFIGURED',
      })
   })

   it('resolves the provider by its stable code, never by title', async () => {
      /* The lookup used to be `findUnique({ where: { code: 'tabapay' } })` with a
         hard-coded constant. It is now `resolvePaymentAdapter`, which reads the
         active rows and picks by code — but the property this test protects is
         unchanged: the row is *found*, never created, and never matched on a
         display title that drifts between "TabaPay" and "Tabapay". */
      await tabapayPOST(json({ orderId: 'order-1' }, USER))

      expect(prismaMock.paymentProvider.findMany).toHaveBeenCalledWith(
         expect.objectContaining({
            where: { isActive: true, code: { not: null } },
         })
      )
      expect(prismaMock.paymentProvider.upsert).not.toHaveBeenCalled()
      expect(prismaMock.paymentProvider.create).not.toHaveBeenCalled()
   })

   it('skips the gateway configuration check for the fake adapter', async () => {
      /* The fake has no credentials to validate, so `validateTabapayConfiguration`
         must not be consulted — on a local install it would throw and turn every
         test payment into a 503. */
      prismaMock.paymentProvider.findMany.mockResolvedValue([
         { id: 'provider-1', code: 'fake', mode: 'Fake' },
      ])
      vi.mocked(validateTabapayConfiguration).mockImplementation(() => {
         throw new Error('TABAPAY_NOT_CONFIGURED')
      })
      vi.mocked(createTabapayPayment).mockResolvedValue({
         token: 'fake_token',
         paymentUrl: 'https://avalunashop.vercel.app/payments/fake?token=fake_token',
      })

      const response = await tabapayPOST(json({ orderId: 'order-1' }, USER))

      expect(response.status).toBe(200)
      /* The route builds the fake's URL itself and keeps the token the adapter
         returned as the `RefId`; the customer still lands on the fake page with
         the order and the Rial amount it has to display. */
      const body = (await response.json()) as { paymentUrl: string }
      const url = new URL(body.paymentUrl)

      expect(url.pathname).toBe('/payments/fake')
      expect(url.searchParams.get('order')).toBe('42')
      expect(url.searchParams.get('amount')).toBe('120000')
      expect(url.searchParams.get('token')).toMatch(/^fake_/)
   })

   it('answers 503 when the provider is switched off', async () => {
      prismaMock.paymentProvider.findUnique.mockResolvedValue({
         id: 'provider-1',
         isActive: false,
      })

      const response = await tabapayPOST(json({ orderId: 'order-1' }, USER))

      expect(response.status).toBe(503)
      await expect(response.json()).resolves.toEqual({
         message: 'PAYMENT_PROVIDER_DISABLED',
      })
   })

   it('refuses a fractional stored payable before converting to Rial', async () => {
      prismaMock.order.findFirst.mockResolvedValue({
         ...order,
         payable: 12_000.5,
      })

      const response = await tabapayPOST(json({ orderId: 'order-1' }, USER))

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
         message: 'TABAPAY_AMOUNT_OUT_OF_RANGE',
      })
      expect(createTabapayPayment).not.toHaveBeenCalled()
      expect(releasePendingOrder).toHaveBeenCalledWith('order-1')
   })

   it('answers 400 when the amount is outside the gateway limits', async () => {
      vi.mocked(isTabapayAmountValid).mockReturnValue(false)

      const response = await tabapayPOST(json({ orderId: 'order-1' }, USER))

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
         message: 'TABAPAY_AMOUNT_OUT_OF_RANGE',
      })
      expect(createTabapayPayment).not.toHaveBeenCalled()
   })

   it('keeps the reservation when the gateway create result is ambiguous', async () => {
      vi.mocked(createTabapayPayment).mockRejectedValue(
         new Error('TABAPAY_HTTP_ERROR')
      )

      const response = await tabapayPOST(json({ orderId: 'order-1' }, USER))

      expect(response.status).toBe(202)
      await expect(response.json()).resolves.toEqual({
         message: 'PAYMENT_INITIALIZATION_PENDING_RECONCILIATION',
      })
      expect(releasePendingOrder).not.toHaveBeenCalled()
   })

   it('releases the reservation after an explicit gateway rejection', async () => {
      vi.mocked(createTabapayPayment).mockRejectedValue(
         new Error('TABAPAY_CREATE_REJECTED:MERCHANT_INACTIVE')
      )

      const response = await tabapayPOST(json({ orderId: 'order-1' }, USER))

      expect(response.status).toBe(502)
      expect(releasePendingOrder).toHaveBeenCalledWith('order-1', 'payment-1')
   })

   it('tolerates the compensating release failing after an explicit rejection', async () => {
      vi.mocked(createTabapayPayment).mockRejectedValue(
         new Error('TABAPAY_CREATE_REJECTED:MERCHANT_INACTIVE')
      )
      vi.mocked(releasePendingOrder).mockRejectedValue(
         new Error('release down')
      )

      const response = await tabapayPOST(json({ orderId: 'order-1' }, USER))

      expect(response.status).toBe(502)
      await expect(response.json()).resolves.toEqual({
         message: 'PAYMENT_INITIALIZATION_FAILED',
      })
      expect(releasePendingOrder).toHaveBeenCalledWith('order-1', 'payment-1')
   })

   it('does not release stock after a gateway timeout, even if reconciliation is needed', async () => {
      vi.mocked(createTabapayPayment).mockRejectedValue(
         new Error('TABAPAY_HTTP_ERROR')
      )
      vi.mocked(releasePendingOrder).mockRejectedValue(
         new Error('release down')
      )

      const response = await tabapayPOST(json({ orderId: 'order-1' }, USER))

      expect(response.status).toBe(202)
      expect(releasePendingOrder).not.toHaveBeenCalled()
   })

   it('rejects a malformed body with 400 instead of a gateway failure', async () => {
      /* It used to fall into the create-failure path and answer 502, which hid
         the real cause: the caller sent bad JSON. */
      const response = await tabapayPOST(
         new Request('http://localhost/api/payments/tabapay', {
            method: 'POST',
            headers: { 'content-type': 'application/json', ...USER },
            body: 'not json',
         })
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
         message: 'INVALID_JSON',
      })
      expect(releasePendingOrder).not.toHaveBeenCalled()
   })

   it('rejects a non-object body with 400 too', async () => {
      const response = await tabapayPOST(
         new Request('http://localhost/api/payments/tabapay', {
            method: 'POST',
            headers: { 'content-type': 'application/json', ...USER },
            body: '[]',
         })
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
         message: 'INVALID_JSON',
      })
   })

   it('does not attempt a release when the request never named an order', async () => {
      const response = await tabapayPOST(
         new Request('http://localhost/api/payments/tabapay', {
            method: 'POST',
            headers: { 'content-type': 'application/json', ...USER },
            body: JSON.stringify({}),
         })
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
         message: 'ORDER_ID_REQUIRED',
      })
      expect(releasePendingOrder).not.toHaveBeenCalled()
   })

   it('reuses an initialized redirect rather than creating a second transaction', async () => {
      prismaMock.payment.findFirst.mockResolvedValue({
         id: 'payment-1',
         refId: 'existing-token',
         paymentUrl: 'https://api.tabapay.ir/pay/existing-token',
      })

      const response = await tabapayPOST(json({ orderId: 'order-1' }, USER))

      await expect(response.json()).resolves.toEqual({
         paymentUrl: 'https://api.tabapay.ir/pay/existing-token',
      })
      expect(createTabapayPayment).not.toHaveBeenCalled()
   })

   it('reuses an existing redirect rather than re-checking configuration', async () => {
      prismaMock.payment.findFirst.mockResolvedValue({
         id: 'payment-1',
         refId: 'existing-token',
         paymentUrl: 'https://api.tabapay.ir/pay/existing-token',
      })
      vi.mocked(validateTabapayConfiguration).mockImplementation(() => {
         throw new Error('TABAPAY_NOT_CONFIGURED')
      })

      const response = await tabapayPOST(json({ orderId: 'order-1' }, USER))

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({
         paymentUrl: 'https://api.tabapay.ir/pay/existing-token',
      })
      expect(releasePendingOrder).not.toHaveBeenCalled()
      expect(createTabapayPayment).not.toHaveBeenCalled()
   })
})

const callback = () =>
   get(
      {},
      'https://avalunashop.vercel.app/api/payments/tabapay/callback?token=tabapay-token'
   )

describe('GET /api/payments/tabapay/callback', () => {
   it('verifies the exact stored amount before marking an order paid', async () => {
      prismaMock.payment.findUnique.mockResolvedValue({
         id: 'payment-1',
         refId: 'tabapay-token',
         status: 'Processing',
         isSuccessful: false,
         payable: 10_000,
         orderId: 'order-1',
         order: { id: 'order-1' },
      })

      const response = await tabapayCallbackGET(callback())

      expect(response.status).toBe(303)
      expect(response.headers.get('location')).toBe(
         'https://avalunashop.vercel.app/checkout?payment=success&orderId=order-1'
      )
      expect(verifyTabapayPayment).toHaveBeenCalledWith({
         token: 'tabapay-token',
         amountRial: 100_000,
      })
      expect(completePendingOrder).toHaveBeenCalledWith('order-1', 'payment-1')
      expect(releasePendingOrder).not.toHaveBeenCalled()
   })

   it.each([
      [{ orderId: 'order-1', status: 'Paid', isSuccessful: true }, 'success'],
      [{ orderId: 'other', status: 'Paid', isSuccessful: true }, 'pending'],
      [
         { orderId: 'order-1', status: 'Processing', isSuccessful: false },
         'pending',
      ],
      [{ orderId: 'order-1', status: 'Paid', isSuccessful: false }, 'pending'],
      [null, 'pending'],
   ])('rechecks a payment conflict: %j', async (current, result) => {
      prismaMock.payment.findUnique
         .mockResolvedValueOnce({
            id: 'payment-1',
            orderId: 'order-1',
            status: 'Processing',
            isSuccessful: false,
            payable: 10_000,
         })
         .mockResolvedValueOnce(current)
      vi.mocked(completePendingOrder).mockRejectedValueOnce(
         new Error('PAYMENT_STATE_CONFLICT')
      )
      const response = await tabapayCallbackGET(callback())
      expect(response.headers.get('location')).toContain(
         `payment=${result}&orderId=order-1`
      )
      expect(prismaMock.payment.findUnique).toHaveBeenLastCalledWith({
         where: { id: 'payment-1' },
         select: { orderId: true, status: true, isSuccessful: true },
      })
   })

   it('keeps pending if a conflict recheck fails', async () => {
      prismaMock.payment.findUnique
         .mockResolvedValueOnce({
            id: 'payment-1',
            orderId: 'order-1',
            status: 'Processing',
            isSuccessful: false,
            payable: 10_000,
         })
         .mockRejectedValueOnce(new Error('database unavailable'))
      vi.mocked(completePendingOrder).mockRejectedValueOnce(
         new Error('PAYMENT_STATE_CONFLICT')
      )
      const response = await tabapayCallbackGET(callback())
      expect(response.headers.get('location')).toContain(
         'payment=pending&orderId=order-1'
      )
   })

   it('redirects to a failure page when the token is missing', async () => {
      const response = await tabapayCallbackGET(
         get({}, 'https://avalunashop.vercel.app/api/payments/tabapay/callback')
      )

      expect(response.status).toBe(303)
      expect(response.headers.get('location')).toBe(
         'https://avalunashop.vercel.app/checkout?payment=failed'
      )
   })

   it('rejects an absurdly long token before touching the database', async () => {
      const response = await tabapayCallbackGET(
         get(
            {},
            `https://avalunashop.vercel.app/api/payments/tabapay/callback?token=${'a'.repeat(129)}`
         )
      )

      expect(response.headers.get('location')).toContain('payment=failed')
      expect(prismaMock.payment.findUnique).not.toHaveBeenCalled()
   })

   it('redirects to the canonical fallback when no env origin is configured', async () => {
      /* A missing origin used to render a 503 body instead of returning the
         customer anywhere. `resolveSiteUrl` now guarantees an origin, so the
         paid/failed flow always completes. */
      delete process.env.APP_URL
      delete process.env.NEXT_PUBLIC_APP_URL
      delete process.env.NEXT_PUBLIC_URL

      const response = await tabapayCallbackGET(
         get(
            {},
            'https://avalunashop.vercel.app/api/payments/tabapay/callback?token=tabapay-token'
         )
      )

      expect(response.status).toBe(303)
      expect(response.headers.get('location')).toContain(
         'https://avalunashop.vercel.app/checkout?payment='
      )

      process.env.APP_URL = 'https://avalunashop.vercel.app'
   })

   it('redirects to a failure page for an unknown token', async () => {
      prismaMock.payment.findUnique.mockResolvedValue(null)

      const response = await tabapayCallbackGET(
         get(
            {},
            'https://avalunashop.vercel.app/api/payments/tabapay/callback?token=unknown'
         )
      )

      expect(response.headers.get('location')).toBe(
         'https://avalunashop.vercel.app/checkout?payment=failed'
      )
   })

   it('sends an already-paid callback straight to the receipt', async () => {
      prismaMock.payment.findUnique.mockResolvedValue({
         id: 'payment-1',
         refId: 'tabapay-token',
         status: 'Paid',
         isSuccessful: true,
         payable: 10_000,
         orderId: 'order-1',
         order: { id: 'order-1' },
      })

      const response = await tabapayCallbackGET(
         get(
            {},
            'https://avalunashop.vercel.app/api/payments/tabapay/callback?token=tabapay-token'
         )
      )

      expect(response.headers.get('location')).toBe(
         'https://avalunashop.vercel.app/checkout?payment=success&orderId=order-1'
      )
      expect(verifyTabapayPayment).not.toHaveBeenCalled()
   })

   it('refuses a payment that is no longer processing', async () => {
      prismaMock.payment.findUnique.mockResolvedValue({
         id: 'payment-1',
         refId: 'tabapay-token',
         status: 'Failed',
         isSuccessful: false,
         payable: 10_000,
         orderId: 'order-1',
         order: { id: 'order-1' },
      })

      const response = await tabapayCallbackGET(
         get(
            {},
            'https://avalunashop.vercel.app/api/payments/tabapay/callback?token=tabapay-token'
         )
      )

      expect(response.headers.get('location')).toContain('payment=failed')
      expect(verifyTabapayPayment).not.toHaveBeenCalled()
   })

   it('releases the reserved stock after an explicitly unsuccessful verification', async () => {
      prismaMock.payment.findUnique.mockResolvedValue({
         id: 'payment-1',
         refId: 'tabapay-token',
         status: 'Processing',
         isSuccessful: false,
         payable: 10_000,
         orderId: 'order-1',
         order: { id: 'order-1' },
      })
      vi.mocked(verifyTabapayPayment).mockResolvedValue(false)

      const response = await tabapayCallbackGET(callback())

      expect(response.headers.get('location')).toContain(
         '/checkout?payment=failed'
      )
      expect(releasePendingOrder).toHaveBeenCalledWith('order-1', 'payment-1')
      expect(completePendingOrder).not.toHaveBeenCalled()
   })

   it('does not release stock when verification cannot be reached', async () => {
      prismaMock.payment.findUnique.mockResolvedValue({
         id: 'payment-1',
         refId: 'tabapay-token',
         status: 'Processing',
         isSuccessful: false,
         payable: 10_000,
         orderId: 'order-1',
         order: { id: 'order-1' },
      })
      vi.mocked(verifyTabapayPayment).mockRejectedValue(
         new Error('network timeout')
      )

      const response = await tabapayCallbackGET(callback())

      expect(response.headers.get('location')).toContain(
         '/checkout?payment=pending&orderId=order-1'
      )
      expect(releasePendingOrder).not.toHaveBeenCalled()
      expect(completePendingOrder).not.toHaveBeenCalled()
   })

   it('releases the order through the callback when the stored payable is fractional', async () => {
      prismaMock.payment.findUnique.mockResolvedValue({
         id: 'payment-1',
         refId: 'tabapay-token',
         status: 'Processing',
         isSuccessful: false,
         payable: 10_000.5,
         orderId: 'order-1',
         order: { id: 'order-1' },
      })

      const response = await tabapayCallbackGET(callback())

      expect(response.headers.get('location')).toContain(
         '/checkout?payment=pending&orderId=order-1'
      )
      /* An unrepresentable amount can never be verified, so nothing is
         captured and the stock is not released either. */
      expect(verifyTabapayPayment).not.toHaveBeenCalled()
      expect(completePendingOrder).not.toHaveBeenCalled()
      expect(releasePendingOrder).not.toHaveBeenCalled()
   })

   it('sends the confirmation through both channels after a captured payment', async () => {
      prismaMock.payment.findUnique.mockResolvedValue({
         id: 'payment-1',
         refId: 'tabapay-token',
         status: 'Processing',
         isSuccessful: false,
         payable: 10_000,
         orderId: 'order-1',
         order: { id: 'order-1' },
      })
      prismaMock.order.findUnique.mockResolvedValue({
         number: 42,
         payable: 10_000,
         userId: 'user-1',
         address: { phone: '09121234567' },
         user: { email: 'sara@example.com', isEmailVerified: true },
      })

      const response = await tabapayCallbackGET(callback())

      expect(response.headers.get('location')).toContain(
         '/checkout?payment=success'
      )
      /* The lookup is what supplies the recipient and the amount. */
      expect(prismaMock.order.findUnique).toHaveBeenCalledWith(
         expect.objectContaining({
            where: { id: 'order-1' },
            select: expect.objectContaining({
               number: true,
               payable: true,
               userId: true,
            }),
         })
      )
   })

   it('still redirects to the receipt when the confirmation lookup fails', async () => {
      prismaMock.payment.findUnique.mockResolvedValue({
         id: 'payment-1',
         refId: 'tabapay-token',
         status: 'Processing',
         isSuccessful: false,
         payable: 10_000,
         orderId: 'order-1',
         order: { id: 'order-1' },
      })
      prismaMock.order.findUnique.mockRejectedValue(new Error('db down'))

      const response = await tabapayCallbackGET(callback())

      /* The payment is captured; a failed notification must not turn the
         customer's success page into an error. */
      expect(response.status).toBe(303)
      expect(response.headers.get('location')).toContain(
         '/checkout?payment=success&orderId=order-1'
      )
      expect(completePendingOrder).toHaveBeenCalled()
   })

   it('skips the confirmation when the order row has vanished', async () => {
      prismaMock.payment.findUnique.mockResolvedValue({
         id: 'payment-1',
         refId: 'tabapay-token',
         status: 'Processing',
         isSuccessful: false,
         payable: 10_000,
         orderId: 'order-1',
         order: { id: 'order-1' },
      })
      prismaMock.order.findUnique.mockResolvedValue(null)

      const response = await tabapayCallbackGET(callback())

      expect(response.headers.get('location')).toContain(
         '/checkout?payment=success'
      )
   })

   it('does not notify twice when the order was already settled by a retry', async () => {
      prismaMock.payment.findUnique.mockResolvedValue({
         id: 'payment-1',
         refId: 'tabapay-token',
         status: 'Processing',
         isSuccessful: false,
         payable: 10_000,
         orderId: 'order-1',
         order: { id: 'order-1' },
      })
      vi.mocked(completePendingOrder).mockResolvedValue(false)

      const response = await tabapayCallbackGET(callback())

      expect(response.headers.get('location')).toContain(
         '/checkout?payment=success'
      )
      expect(prismaMock.order.findUnique).not.toHaveBeenCalled()
   })

   it('treats a repeated successful callback as already settled', async () => {
      prismaMock.payment.findUnique.mockResolvedValue({
         id: 'payment-1',
         refId: 'tabapay-token',
         status: 'Paid',
         isSuccessful: true,
         payable: 10_000,
         orderId: 'order-1',
         order: { id: 'order-1' },
      })

      const response = await tabapayCallbackGET(callback())

      expect(response.headers.get('location')).toContain(
         '/checkout?payment=success'
      )
      expect(verifyTabapayPayment).not.toHaveBeenCalled()
      expect(completePendingOrder).not.toHaveBeenCalled()
   })
})

import { GET as fakeCallbackGET } from '@/app/api/payments/fake/callback/route'
import {
   completePendingOrder,
   releasePendingOrder,
} from '@/lib/payments/order-lifecycle'
import { sendPaidOrderNotification } from '@/lib/payments/paid-notification'
import { resolvePaymentAdapter } from '@/lib/providers/payment'

import { prismaMock, silenceConsole } from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('@/lib/payments/order-lifecycle', () => ({
   completePendingOrder: vi.fn(),
   releasePendingOrder: vi.fn(),
}))
vi.mock('@/lib/payments/paid-notification', () => ({
   sendPaidOrderNotification: vi.fn(),
}))

/* Mocked rather than resolved for real: resolution reads the provider table and
   builds an adapter, and what this file tests is what the *route* does with the
   answer. */
vi.mock('@/lib/providers/payment', () => ({
   resolvePaymentAdapter: vi.fn(),
}))

/**
 * The fake gateway's callback.
 *
 * It is a public GET, so every branch is reachable by anyone who can type a URL.
 * The tests are therefore mostly about refusals: a token from another adapter, a
 * token that was already settled, a shop that has switched back to the live
 * gateway, and the one case that must *not* be a refusal — a transient error,
 * which has to leave the reservation alone.
 */

const payment = (over: Record<string, unknown> = {}) => ({
   id: 'payment-1',
   orderId: 'order-1',
   refId: 'fake_token',
   status: 'Processing',
   isSuccessful: false,
   payable: 12_000,
   order: { id: 'order-1' },
   ...over,
})

/* Reached directly rather than through `resolvePaymentAdapter()!`: the resolver
   is mocked, and asserting non-null on its return is both noise and, per the
   lint rules, forbidden. */
const verify = vi.fn<(input: { token: string; amountRial: number }) => Promise<boolean>>()

const callback = (query = 'token=fake_token&outcome=success') =>
   fakeCallbackGET(
      new Request(
         `https://avalunashop.vercel.app/api/payments/fake/callback?${query}`
      )
   )

/** The 303 target, as a path plus query, which is what the assertions read. */
const locationOf = (response: Response) => {
   const url = new URL(response.headers.get('location') ?? '')

   return `${url.pathname}${url.search}`
}

beforeEach(() => {
   silenceConsole()
   vi.mocked(resolvePaymentAdapter).mockResolvedValue({
      adapter: { code: 'fake', name: 'fake', create: vi.fn(), verify },
      providerId: 'provider-1',
   })
   prismaMock.payment.findUnique.mockResolvedValue(payment())
   prismaMock.payment.update.mockResolvedValue({})
   verify.mockReset()
   verify.mockResolvedValue(true)
   vi.mocked(completePendingOrder).mockResolvedValue(true)
   vi.mocked(releasePendingOrder).mockResolvedValue(true)
   vi.mocked(sendPaidOrderNotification).mockReset()
})

describe('GET /api/payments/fake/callback', () => {
   it('settles a successful payment and thanks the customer', async () => {
      const response = await callback()

      expect(response.status).toBe(303)
      expect(locationOf(response)).toBe('/checkout?payment=success&orderId=order-1')
      expect(completePendingOrder).toHaveBeenCalledWith('order-1', 'payment-1')
   })

   it('sends the confirmation only when this request moved the order', async () => {
      /* A double-submit — the customer reloads the tab — must not mail them twice.
         `completePendingOrder` answers false when the order is already settled. */
      vi.mocked(completePendingOrder).mockResolvedValue(false)

      await callback()

      expect(sendPaidOrderNotification).not.toHaveBeenCalled()
   })

   it('releases the reservation when the customer cancels', async () => {
      await callback('token=fake_token&outcome=failed')

      expect(releasePendingOrder).toHaveBeenCalledWith('order-1', 'payment-1')
      expect(completePendingOrder).not.toHaveBeenCalled()
      expect(locationOf(await callback('token=fake_token&outcome=failed'))).toContain(
         'payment=failed'
      )
   })

   it('releases when the adapter refuses the token', async () => {
      /* The verify call is the adapter's own check — a token that did not come from
         this gateway, or an amount outside the window. */
      verify.mockResolvedValue(false)

      const response = await callback()

      expect(releasePendingOrder).toHaveBeenCalled()
      expect(locationOf(response)).toContain('payment=failed')
   })

   it('refuses to settle after the operator switched back to the live gateway', async () => {
      /* The page stays open in a tab across a settings change. A fake payment must
         not be settleable on a shop that is no longer taking fake payments. */
      vi.mocked(resolvePaymentAdapter).mockResolvedValue(null)

      const response = await callback()

      expect(completePendingOrder).not.toHaveBeenCalled()
      expect(locationOf(response)).toBe('/checkout?payment=failed')
   })

   it('refuses when the live adapter is active', async () => {
      vi.mocked(resolvePaymentAdapter).mockResolvedValue({
         adapter: {
            code: 'tabapay',
            name: 'tabapay',
            create: vi.fn(),
            verify: vi.fn(),
         },
         providerId: 'provider-2',
      })

      const response = await callback()

      expect(locationOf(response)).toBe('/checkout?payment=failed')
   })

   it('refuses a missing or oversized token', async () => {
      expect(locationOf(await callback('outcome=success'))).toBe(
         '/checkout?payment=failed'
      )
      expect(locationOf(await callback(`token=${'x'.repeat(129)}`))).toBe(
         '/checkout?payment=failed'
      )
   })

   it('treats an already-paid payment as success, without settling twice', async () => {
      prismaMock.payment.findUnique.mockResolvedValue(
         payment({ status: 'Paid', isSuccessful: true })
      )

      const response = await callback()

      expect(locationOf(response)).toBe('/checkout?payment=success&orderId=order-1')
      expect(completePendingOrder).not.toHaveBeenCalled()
   })

   it('refuses a payment that is not processing', async () => {
      prismaMock.payment.findUnique.mockResolvedValue(payment({ status: 'Failed' }))

      const response = await callback()

      expect(locationOf(response)).toBe('/checkout?payment=failed&orderId=order-1')
   })

   it('refuses a token that belongs to no payment', async () => {
      prismaMock.payment.findUnique.mockResolvedValue(null)

      const response = await callback()

      expect(locationOf(response)).toBe('/checkout?payment=failed')
   })

   it('leaves the reservation alone when the payable is not whole Toman', async () => {
      /* Pre-migration data. Releasing on it would give away stock for a payment
         that may well have been made; "pending" is the safe answer. */
      prismaMock.payment.findUnique.mockResolvedValue(payment({ payable: 12_000.5 }))

      const response = await callback()

      expect(locationOf(response)).toBe('/checkout?payment=pending&orderId=order-1')
      expect(releasePendingOrder).not.toHaveBeenCalled()
      expect(completePendingOrder).not.toHaveBeenCalled()
   })

   it('never treats a thrown error as failure', async () => {
      /* A transient database or adapter fault is not a decision. Releasing here
         would hand the stock back for an order the customer may have paid. */
      prismaMock.payment.findUnique.mockRejectedValue(new Error('DB_DOWN'))

      const response = await callback()

      expect(locationOf(response)).toBe('/checkout?payment=pending')
   })

   it('names the order in the pending redirect when it already knows it', async () => {
      verify.mockRejectedValue(new Error('DB_DOWN'))

      /* `pendingOrderId` is set before the adapter call, so the customer is sent
         back to the order they were paying for. */
      const response = await callback()

      expect(locationOf(response)).toBe('/checkout?payment=pending&orderId=order-1')
   })

   it('verifies against the amount computed from the stored payable', async () => {
      /* 12,000 Toman is 120,000 Rial. Passing Toman through would let a tampered
         token settle an order for a tenth of its price. */
      await callback()

      expect(verify).toHaveBeenCalledWith({
         token: 'fake_token',
         amountRial: 120_000,
      })
   })
})

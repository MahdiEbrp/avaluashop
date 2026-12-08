/**
 * The fake payment gateway.
 *
 * Two properties are worth pinning and everything else follows from them:
 *
 *   1. **The token is a `Payment.refId`.** The callback finds the row by token
 *      exactly as the live adapter's callback does, so nothing downstream — the
 *      reservation, the order transition, the notification — needs to know which
 *      adapter ran.
 *   2. **It refuses the same amounts the live gateway refuses.** A fake that
 *      accepted 10 Rial would let an out-of-range bug pass locally and fail in
 *      production, which is the one thing a local fake must not do.
 */
import {
   FakePaymentAdapter,
   isFakePaymentAmountValid,
} from '@/lib/providers/fake-payment'
import { TABAPAY_MAX_RIAL, TABAPAY_MIN_RIAL } from '@/lib/providers/payment'

/* `orderNumber` is a number: it is the order's `number` column, and the gateway
   carries it into a URL where a string would silently work for either. */
const order = { amountRial: 5_000_000, orderNumber: 1204, mobile: '09121234567' }

describe('FakePaymentAdapter.create', () => {
   it('returns a token prefixed so it cannot be confused with a real one', async () => {
      const created = await new FakePaymentAdapter().create(order)

      expect(created.token).toMatch(/^fake_[0-9a-f-]{36}$/)
   })

   it('redirects to the local page, not the real gateway', async () => {
      /* A fake returning `https://api.tabapay.ir/…` would be claiming to be
         something it is not, and the callback route would then have to guess. */
      const created = await new FakePaymentAdapter().create(order)

      expect(created.paymentUrl).toContain('/payments/fake')
      expect(created.paymentUrl).not.toContain('tabapay')
   })

   it('carries the token, order number and amount in the query', async () => {
      const created = await new FakePaymentAdapter().create(order)
      const url = new URL(created.paymentUrl)

      expect(url.searchParams.get('token')).toBe(created.token)
      expect(url.searchParams.get('order')).toBe('1204')
      expect(url.searchParams.get('amount')).toBe('5000000')
   })

   it('issues a distinct token every time', async () => {
      /* Two checkouts of the same cart must not collide on `refId`, which is
         unique in the schema. */
      const adapter = new FakePaymentAdapter()
      const first = await adapter.create(order)
      const second = await adapter.create(order)

      expect(first.token).not.toBe(second.token)
   })

   it('refuses an amount below the gateway floor', () => {
      /* Thrown before a Promise is returned — `create` is not `async` (it has
         nothing to await), so the refusal is synchronous. Either way the caller
         never receives a token. */
      expect(() =>
         new FakePaymentAdapter().create({
            ...order,
            amountRial: TABAPAY_MIN_RIAL - 1,
         })
      ).toThrow('FAKE_PAYMENT_AMOUNT_OUT_OF_RANGE')
   })

   it('refuses an amount above the gateway ceiling', () => {
      expect(() =>
         new FakePaymentAdapter().create({
            ...order,
            amountRial: TABAPAY_MAX_RIAL + 1,
         })
      ).toThrow('FAKE_PAYMENT_AMOUNT_OUT_OF_RANGE')
   })

   it('refuses a fractional amount', () => {
      /* The gateway takes whole Rial. A fractional value is pre-migration data or
         a bad write, and rounding it here would move money that was never
         authorised. */
      expect(() =>
         new FakePaymentAdapter().create({ ...order, amountRial: 5_000_000.5 })
      ).toThrow('FAKE_PAYMENT_AMOUNT_OUT_OF_RANGE')
   })
})

describe('FakePaymentAdapter.verify', () => {
   it('accepts a well-formed token at a valid amount', async () => {
      await expect(
         new FakePaymentAdapter().verify({ token: 'fake_abc', amountRial: 5_000_000 })
      ).resolves.toBe(true)
   })

   it('rejects a token that did not come from this adapter', async () => {
      /* The callback is a public URL. A live token — or anything else — must not
         be settleable by the fake, or a customer could change the `token`
         parameter of a fake URL and settle an order they never paid. */
      await expect(
         new FakePaymentAdapter().verify({ token: 'tp_live_123', amountRial: 5_000_000 })
      ).resolves.toBe(false)
   })

   it('rejects an out-of-range amount even with a good token', async () => {
      await expect(
         new FakePaymentAdapter().verify({ token: 'fake_abc', amountRial: 10 })
      ).resolves.toBe(false)
   })
})

describe('isFakePaymentAmountValid', () => {
   it('accepts the whole inclusive window', () => {
      expect(isFakePaymentAmountValid(TABAPAY_MIN_RIAL)).toBe(true)
      expect(isFakePaymentAmountValid(TABAPAY_MAX_RIAL)).toBe(true)
   })

   it('rejects non-integers, NaN and infinities', () => {
      expect(isFakePaymentAmountValid(1.5)).toBe(false)
      expect(isFakePaymentAmountValid(Number.NaN)).toBe(false)
      expect(isFakePaymentAmountValid(Number.POSITIVE_INFINITY)).toBe(false)
      expect(isFakePaymentAmountValid(Number.MAX_SAFE_INTEGER + 1)).toBe(false)
   })

   it('rejects zero and negatives', () => {
      expect(isFakePaymentAmountValid(0)).toBe(false)
      expect(isFakePaymentAmountValid(-1)).toBe(false)
   })
})

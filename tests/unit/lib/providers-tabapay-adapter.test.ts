/**
 * TabaPay behind the `PaymentAdapter` interface.
 *
 * The wrapper is deliberately thin, and the tests are written to keep it that way:
 * they assert *delegation*, not behaviour. Amount bounds, token semantics and the
 * three-way verify all live in `tabapay.ts`, and a rule duplicated here would be a
 * second place to change and a second place to get out of step.
 */
import { createTabapayPayment, verifyTabapayPayment } from '@/lib/payments/tabapay'
import { TabapayPaymentAdapter } from '@/lib/providers/tabapay-adapter'

import { silenceConsole } from '../api/helpers'

vi.mock('@/lib/payments/tabapay', () => ({
   createTabapayPayment: vi.fn(),
   verifyTabapayPayment: vi.fn(),
   TABAPAY_PROVIDER_CODE: 'tabapay',
}))

const adapter = new TabapayPaymentAdapter()

beforeEach(() => {
   silenceConsole()
   vi.mocked(createTabapayPayment).mockResolvedValue({
      token: 'tabapay-token',
      paymentUrl: 'https://api.tabapay.ir/pay/tabapay-token',
   })
   vi.mocked(verifyTabapayPayment).mockResolvedValue(true)
})

describe('TabapayPaymentAdapter', () => {
   it('is named by the code the database stores', () => {
      /* `name` is the adapter identity `resolvePaymentAdapter` matches a row's
         `code` against; a decorative name here would make the row unresolvable. */
      expect(adapter.code).toBe('tabapay')
      expect(adapter.name).toBe('tabapay')
   })

   it('creates through the gateway, passing the input through untouched', async () => {
      const input = {
         amountRial: 120_000,
         orderNumber: 1204,
         mobile: '09121234567',
      }

      await expect(adapter.create(input)).resolves.toEqual({
         token: 'tabapay-token',
         paymentUrl: 'https://api.tabapay.ir/pay/tabapay-token',
      })
      expect(createTabapayPayment).toHaveBeenCalledWith(input)
   })

   it('lets the gateway refuse an out-of-range amount', async () => {
      /* The wrapper does not pre-check the bounds: one rule, in one place. */
      vi.mocked(createTabapayPayment).mockRejectedValue(
         new Error('TABAPAY_AMOUNT_OUT_OF_RANGE')
      )

      await expect(
         adapter.create({ amountRial: 1, orderNumber: 1 })
      ).rejects.toThrow('TABAPAY_AMOUNT_OUT_OF_RANGE')
   })

   it('verifies through the gateway', async () => {
      await expect(
         adapter.verify({ token: 'tabapay-token', amountRial: 120_000 })
      ).resolves.toBe(true)
      expect(verifyTabapayPayment).toHaveBeenCalledWith({
         token: 'tabapay-token',
         amountRial: 120_000,
      })
   })

   it('passes a refusal through as false, not as an exception', async () => {
      /* The callback branches on the boolean; turning a refusal into a throw
         would be read as a transient fault and leave the order pending forever. */
      vi.mocked(verifyTabapayPayment).mockResolvedValue(false)

      await expect(
         adapter.verify({ token: 'other', amountRial: 120_000 })
      ).resolves.toBe(false)
   })

   it('lets a transport failure reach the caller', async () => {
      /* The opposite case: a *fault* is not a refusal. The callback must be able to
         tell them apart, so this one is allowed to throw. */
      vi.mocked(verifyTabapayPayment).mockRejectedValue(
         new Error('TABAPAY_VERIFY_FAILED')
      )

      await expect(
         adapter.verify({ token: 'tabapay-token', amountRial: 120_000 })
      ).rejects.toThrow('TABAPAY_VERIFY_FAILED')
   })

   it('carries no mobile when the order has no address phone', async () => {
      /* Guest and pickup orders have no phone on the address, and the gateway
         accepts that; passing `undefined` explicitly is what the type allows. */
      await adapter.create({ amountRial: 120_000, orderNumber: 1204 })

      expect(createTabapayPayment).toHaveBeenCalledWith({
         amountRial: 120_000,
         orderNumber: 1204,
      })
   })
})

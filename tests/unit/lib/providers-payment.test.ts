/**
 * Adapter resolution: which row serves a shop, and what happens when the answer
 * is "none".
 *
 * The bug this file exists for is the `code` column. Providers created through
 * the admin panel used to be written with `code = null`, and because resolution
 * matched on `title` there was always a second, credential-less row that shadowed
 * the configured one. Resolution is by `code` now, and a null code is a
 * configuration error rather than a fallback — so these tests pin the shape of
 * the query (`code: { not: null }`) as much as the return value.
 */
import { FakePaymentAdapter } from '@/lib/providers/fake-payment'
import {
   PAYMENT_ADAPTER_CODES,
   TABAPAY_MAX_RIAL,
   TABAPAY_MIN_RIAL,
   adapterForMode,
   resolvePaymentAdapter,
} from '@/lib/providers/payment'
import { TabapayPaymentAdapter } from '@/lib/providers/tabapay-adapter'

import { prismaMock, resetPrismaMock } from '../support/db'

vi.mock('@/lib/prisma', () => import('../support/db').then((m) => m.prismaModule()))

/* `tabapay-adapter` pulls in the gateway client, which needs the settings-crypto
   native binding and cannot load under the test runner. The adapter's own
   behaviour is covered against the mocked `src/lib/payments/tabapay` in
   `providers-tabapay-adapter.test.ts`; here only the class identity matters. */
vi.mock('@/lib/payments/tabapay', () => ({
   TABAPAY_PROVIDER_CODE: 'tabapay',
   createTabapayPayment: vi.fn(),
   verifyTabapayPayment: vi.fn(),
   validateTabapayConfiguration: vi.fn(),
   isTabapayAmountValid: vi.fn(),
}))

beforeEach(() => {
   resetPrismaMock()
})

/** One stored provider row, as `findMany` would return it. */
const row = (over: Record<string, unknown> = {}) => ({
   id: 'provider-1',
   code: 'fake',
   mode: 'Fake',
   ...over,
})

describe('resolvePaymentAdapter', () => {
   it('returns the fake adapter for a fake row', async () => {
      prismaMock.paymentProvider.findMany.mockResolvedValue([row()])

      const resolved = await resolvePaymentAdapter('development')

      expect(resolved?.adapter).toBeInstanceOf(FakePaymentAdapter)
      expect(resolved?.providerId).toBe('provider-1')
   })

   it('returns the TabaPay adapter for a tabapay row', async () => {
      prismaMock.paymentProvider.findMany.mockResolvedValue([
         row({ code: 'tabapay', mode: 'Live' }),
      ])

      const resolved = await resolvePaymentAdapter('development')

      expect(resolved?.adapter).toBeInstanceOf(TabapayPaymentAdapter)
   })

   it('ignores rows with a null code instead of guessing an adapter', async () => {
      /* This is the `code` bug's invariant. A null-code row is a row no adapter
         can serve, and the query excludes it so it can never be chosen. */
      prismaMock.paymentProvider.findMany.mockResolvedValue([])

      await expect(resolvePaymentAdapter('development')).resolves.toBeNull()

      expect(prismaMock.paymentProvider.findMany).toHaveBeenCalledWith(
         expect.objectContaining({
            where: { isActive: true, code: { not: null } },
         })
      )
   })

   it('returns null when there is no active provider at all', async () => {
      prismaMock.paymentProvider.findMany.mockResolvedValue([])

      await expect(resolvePaymentAdapter('development')).resolves.toBeNull()
   })

   it('skips rows whose code has no adapter, and keeps looking', async () => {
      /* An unknown code is dead weight from a removed integration. Skipping it is
         right; returning null on the first one would strand a working provider
         behind it. */
      prismaMock.paymentProvider.findMany.mockResolvedValue([
         row({ code: 'zarinpal', id: 'dead' }),
         row({ code: 'fake', id: 'live-one' }),
      ])

      const resolved = await resolvePaymentAdapter('development')

      expect(resolved?.providerId).toBe('live-one')
   })

   it('refuses a fake row in production, loudly', async () => {
      /* Not "skips" and not "falls back to live": a production database holding a
         fake provider must stop the request. Settling orders without money is the
         exact failure the mode column exists to prevent. */
      prismaMock.paymentProvider.findMany.mockResolvedValue([row()])

      await expect(resolvePaymentAdapter('production')).rejects.toThrow(
         'FAKE_PROVIDER_FORBIDDEN_IN_PRODUCTION:payment:fake'
      )
   })

   it('allows a live row in production', async () => {
      prismaMock.paymentProvider.findMany.mockResolvedValue([
         row({ code: 'tabapay', mode: 'Live' }),
      ])

      const resolved = await resolvePaymentAdapter('production')

      expect(resolved?.adapter).toBeInstanceOf(TabapayPaymentAdapter)
   })

   it('orders rows by title, so "first active" is deterministic', async () => {
      prismaMock.paymentProvider.findMany.mockResolvedValue([])

      await resolvePaymentAdapter('development')

      expect(prismaMock.paymentProvider.findMany).toHaveBeenCalledWith(
         expect.objectContaining({ orderBy: { title: 'asc' } })
      )
   })
})

describe('adapterForMode', () => {
   it('passes a live adapter through in any environment', () => {
      expect(adapterForMode('tabapay', 'Live', 'production')).toBe('tabapay')
      expect(adapterForMode('tabapay', 'Live', 'development')).toBe('tabapay')
   })

   it('passes a fake adapter through outside production', () => {
      expect(adapterForMode('fake', 'Fake', 'development')).toBe('fake')
   })

   it('refuses a fake adapter in production', () => {
      expect(() => adapterForMode('fake', 'Fake', 'production')).toThrow(
         'FAKE_PROVIDER_FORBIDDEN_IN_PRODUCTION:payment:fake'
      )
   })
})

describe('the adapter vocabulary', () => {
   it('lists exactly the codes that have an implementation', () => {
      /* `code` is a stored value. Adding one to this list without writing an
         adapter means `resolvePaymentAdapter` silently skips every such row, so
         the list and the switch in that function must agree. */
      expect(PAYMENT_ADAPTER_CODES).toEqual(['tabapay', 'fake'])
   })

   it('publishes the gateway bounds both adapters enforce', () => {
      /* The fake honours the same window on purpose: a fake that accepted any
         amount would let an out-of-range bug pass locally and fail in production. */
      expect(TABAPAY_MIN_RIAL).toBe(100_000)
      expect(TABAPAY_MAX_RIAL).toBe(500_000_000)
   })
})

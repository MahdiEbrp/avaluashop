import FakeGatewayPage from '@/app/(store)/(routes)/payments/fake/page'
import { FakeGatewayPanel } from '@/components/store/fake-gateway-panel'
import { resolvePaymentAdapter } from '@/lib/providers/payment'
import { fireEvent, render, screen } from '@testing-library/react'

import { NotFoundError } from '../support/navigation'

/**
 * The fake gateway: the page a customer lands on when the shop is in fake mode,
 * and the two buttons on it.
 *
 * The page's job is to be unreachable on a live shop. `notFound()` rather than an
 * error page is the honest answer there — the route does not exist, and a page
 * that explains itself would confirm the URL is real.
 */
vi.mock('next/navigation', async () => await import('../support/navigation'))

vi.mock('@/lib/providers/payment', () => ({
   resolvePaymentAdapter: vi.fn(),
}))

const fakeAdapter = {
   adapter: { code: 'fake' as const, name: 'fake' as const, create: vi.fn(), verify: vi.fn() },
   providerId: 'provider-1',
}

const liveAdapter = {
   adapter: {
      code: 'tabapay' as const,
      name: 'tabapay' as const,
      create: vi.fn(),
      verify: vi.fn(),
   },
   providerId: 'provider-2',
}

const searchParams = (params: Record<string, string>) =>
   Promise.resolve(params)

beforeEach(() => {
   vi.mocked(resolvePaymentAdapter).mockResolvedValue(fakeAdapter)
})

describe('FakeGatewayPage', () => {
   it('renders the panel with the order and the amount in Toman', async () => {
      /* The gateway carries Rial; the customer reads Toman. 120,000 Rial is
         12,000 Toman, and formatting the Rial figure straight through would show
         ten times the order. */
      render(
         await FakeGatewayPage({
            searchParams: searchParams({
               token: 'fake_token',
               order: '1204',
               amount: '120000',
            }),
         })
      )

      expect(screen.getByText('1204')).toBeInTheDocument()
      expect(screen.getByText(/۱۲٬۰۰۰/)).toBeInTheDocument()
   })

   it('says so when the amount is missing or unreadable', async () => {
      render(
         await FakeGatewayPage({
            searchParams: searchParams({ token: 'fake_token', order: '1204' }),
         })
      )

      /* A wrong number here is worse than no number: it is the thing the customer
         checks before pressing pay. */
      expect(screen.queryByText(/تومان/)).not.toBeInTheDocument()
   })

   it('shows a dash rather than an empty cell when no order number is given', async () => {
      /* The token is the identity; the order number is decoration. A missing one
         must not render an empty `<dd>` that reads as a layout bug. */
      render(
         await FakeGatewayPage({
            searchParams: searchParams({ token: 'fake_token' }),
         })
      )

      expect(screen.getByText('—')).toBeInTheDocument()
   })

   it('is unreachable when the active provider is not the fake', async () => {
      vi.mocked(resolvePaymentAdapter).mockResolvedValue(liveAdapter)

      await expect(
         FakeGatewayPage({
            searchParams: searchParams({ token: 'fake_token', order: '1' }),
         })
      ).rejects.toBeInstanceOf(NotFoundError)
   })

   it('is unreachable with no token', async () => {
      /* Bookmarking or hand-typing the path must not produce a working gateway. */
      await expect(
         FakeGatewayPage({ searchParams: searchParams({ order: '1204' }) })
      ).rejects.toBeInstanceOf(NotFoundError)
   })

   it('is unreachable when no provider is configured at all', async () => {
      vi.mocked(resolvePaymentAdapter).mockResolvedValue(null)

      await expect(
         FakeGatewayPage({
            searchParams: searchParams({ token: 'fake_token' }),
         })
      ).rejects.toBeInstanceOf(NotFoundError)
   })
})

describe('FakeGatewayPanel', () => {
   const panel = () =>
      render(
         <FakeGatewayPanel
            token="fake_token"
            orderNumber="1204"
            amountLabel="۱۲٬۰۰۰ تومان"
         />
      )

   it('shows the order and the amount it was given', () => {
      panel()

      expect(screen.getByText('1204')).toBeInTheDocument()
      expect(screen.getByText('۱۲٬۰۰۰ تومان')).toBeInTheDocument()
   })

   it('navigates to the callback with outcome=success on pay', () => {
      /* A full navigation, not a fetch: the callback answers 303 and the browser
         has to follow it to the checkout confirmation. */
      const assign = vi.fn()
      vi.stubGlobal('location', { assign })

      panel()
      /* Named exactly: the cancel button's own label («انصراف از پرداخت»)
         contains «پرداخت», so a substring match finds both. */
      fireEvent.click(
         screen.getByRole('button', { name: 'پرداخت موفق (آزمایشی)' })
      )

      expect(assign).toHaveBeenCalledWith(
         expect.stringContaining('outcome=success')
      )
      expect(assign).toHaveBeenCalledWith(expect.stringContaining('token=fake_token'))
      vi.unstubAllGlobals()
   })

   it('navigates with outcome=failed on cancel', () => {
      const assign = vi.fn()
      vi.stubGlobal('location', { assign })

      panel()
      fireEvent.click(
         screen.getByRole('button', { name: 'انصراف از پرداخت' })
      )

      expect(assign).toHaveBeenCalledWith(
         expect.stringContaining('outcome=failed')
      )
      vi.unstubAllGlobals()
   })

   it('escapes a token rather than pasting it into a URL', () => {
      /* The token comes from a query string. It is `fake_<uuid>` today, but a
         value with `&` or `#` would silently rewrite the callback's parameters. */
      const assign = vi.fn()
      vi.stubGlobal('location', { assign })

      render(
         <FakeGatewayPanel
            token="fake_ö&x=1"
            orderNumber="1204"
            amountLabel="۱۲٬۰۰۰ تومان"
         />
      )
      fireEvent.click(
         screen.getByRole('button', { name: 'پرداخت موفق (آزمایشی)' })
      )

      expect(assign).toHaveBeenCalledWith(
         expect.stringContaining('token=fake_%C3%B6%26x%3D1')
      )
      vi.unstubAllGlobals()
   })
})

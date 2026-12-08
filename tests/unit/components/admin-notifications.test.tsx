import AdminNotificationsPage from '@/app/admin/(dashboard)/notifications/page'
import { readCapturedEmail, resolveEmailProvider } from '@/lib/mail'
import { readCapturedSms, resolveSmsProvider } from '@/lib/sms'
import { render, screen } from '@testing-library/react'

/**
 * The captured-messages screen.
 *
 * This is the surface the fakes exist for: a code that was "sent" has to be
 * readable by whoever is testing the shop, or the login flow can only be driven
 * by opening the database. The tests therefore care about three things — that a
 * code is visible, that an HTML body does not land in the list as markup, and that
 * the screen tells the truth about which adapters are active.
 */
vi.mock('@/lib/sms', () => ({
   resolveSmsProvider: vi.fn(),
   readCapturedSms: vi.fn(),
}))
vi.mock('@/lib/mail', () => ({
   resolveEmailProvider: vi.fn(),
   readCapturedEmail: vi.fn(),
}))

const sms = (over: Record<string, unknown> = {}) => ({
   id: 'sms-1',
   recipient: '09121234567',
   body: 'الگو #100000 — Code: 800710',
   createdAt: new Date('2026-12-01T10:00:00Z'),
   ...over,
})

const email = (over: Record<string, unknown> = {}) => ({
   id: 'email-1',
   recipient: 'buyer@example.com',
   subject: 'سفارش شما ثبت شد',
   body: '<div dir="rtl"><p>سفارش ۱۲۰۴ ثبت شد</p></div>',
   createdAt: new Date('2026-12-01T11:00:00Z'),
   ...over,
})

const page = (channel?: string) =>
   AdminNotificationsPage({
      searchParams: Promise.resolve(channel ? { channel } : {}),
   })

beforeEach(() => {
   vi.mocked(resolveSmsProvider).mockResolvedValue({ name: 'fake' } as never)
   vi.mocked(resolveEmailProvider).mockResolvedValue({ name: 'fake' } as never)
   vi.mocked(readCapturedSms).mockResolvedValue([])
   vi.mocked(readCapturedEmail).mockResolvedValue([])
})

describe('AdminNotificationsPage', () => {
   it('makes a captured login code visible', async () => {
      /* The whole point: the six digits an operator needs to finish a login are
         on the screen, not only in the database. */
      vi.mocked(readCapturedSms).mockResolvedValue([sms()] as never)

      render(await page())

      expect(screen.getByText('800710', { exact: false })).toBeInTheDocument()
   })

   it('strips an HTML body so the list is readable', async () => {
      /* The fake stores the whole document a real send would carry. Rendered raw
         it reads as a bug in this screen rather than as an HTML email. */
      vi.mocked(readCapturedEmail).mockResolvedValue([email()] as never)

      render(await page())

      expect(screen.getByText(/سفارش ۱۲۰۴ ثبت شد/)).toBeInTheDocument()
      expect(screen.queryByText(/<div/)).not.toBeInTheDocument()
      expect(screen.queryByText(/dir="rtl"/)).not.toBeInTheDocument()
   })

   it('leaves a plain-text body alone', async () => {
      vi.mocked(readCapturedEmail).mockResolvedValue([
         email({ body: 'سفارش ۷ ثبت شد' }),
      ] as never)

      render(await page())

      expect(screen.getByText('سفارش ۷ ثبت شد')).toBeInTheDocument()
   })

   it('decodes the two entities an HTML mail body actually uses', async () => {
      /* `&nbsp;` and `&amp;` are what a template emits; showing them literally
         makes the body look double-encoded.
         A body with a tag on it — entity decoding only runs on HTML, because a
         plain-text body has no entities to decode and rewriting one would corrupt
         a message that legitimately contains `&amp;`. */
      vi.mocked(readCapturedEmail).mockResolvedValue([
         email({ body: '<p>قیمت&nbsp;نهایی &amp; مبلغ</p>' }),
      ] as never)

      render(await page())

      /* Matched on the whole rendered string: `getByText` normalises whitespace,
         so the collapsed body has to be compared as one run. */
      expect(
         screen.getByText((_, node) => node?.textContent === 'قیمت نهایی & مبلغ')
      ).toBeInTheDocument()
   })

   it('leaves entities alone in a plain-text body', async () => {
      /* The counterpart to the test above: `plainText` returns early when there is
         no markup, so `&amp;` in a text-only body is a literal the sender meant. */
      vi.mocked(readCapturedEmail).mockResolvedValue([
         email({ body: 'A &amp; B' }),
      ] as never)

      render(await page())

      expect(screen.getByText('A &amp; B')).toBeInTheDocument()
   })

   it('lists both channels, newest first', async () => {
      /* One list, because both channels are read for the same question: what did
         the customer actually receive? */
      vi.mocked(readCapturedSms).mockResolvedValue([sms()] as never)
      vi.mocked(readCapturedEmail).mockResolvedValue([email()] as never)

      render(await page())

      const items = screen.getAllByRole('listitem')

      expect(items).toHaveLength(2)
      /* The email is an hour newer than the SMS, so it comes first. */
      expect(items[0]).toHaveTextContent('buyer@example.com')
   })

   it('filters to one channel', async () => {
      vi.mocked(readCapturedSms).mockResolvedValue([sms()] as never)
      vi.mocked(readCapturedEmail).mockResolvedValue([email()] as never)

      render(await page('email'))

      expect(screen.getAllByRole('listitem')).toHaveLength(1)
      expect(screen.getAllByRole('listitem')[0]).toHaveTextContent(
         'buyer@example.com'
      )
   })

   it('ignores a channel it does not know', async () => {
      /* A hand-edited query string must not produce an empty list that looks like
         a broken screen. */
      vi.mocked(readCapturedSms).mockResolvedValue([sms()] as never)

      render(await page('push'))

      expect(screen.getAllByRole('listitem')).toHaveLength(1)
   })

   it('marks the active filter for the screen reader', async () => {
      render(await page('sms'))

      expect(screen.getByRole('link', { current: 'page' })).toBeInTheDocument()
   })

   it('says the adapters are fakes when both are', async () => {
      render(await page())

      expect(
         screen.getByText(/هر دو کانال آزمایشی‌اند/)
      ).toBeInTheDocument()
   })

   it('says so when an adapter is live', async () => {
      /* The note has to change: a screen that always says "nothing was really
         sent" would be wrong, and dangerously reassuring, on a live shop. */
      vi.mocked(resolveEmailProvider).mockResolvedValue({ name: 'live' } as never)

      render(await page())

      expect(screen.getByText(/دست‌کم یکی از کانال‌ها واقعی است/)).toBeInTheDocument()
   })

   it('renders an empty state rather than a bare list', async () => {
      render(await page())

      expect(screen.queryAllByRole('listitem')).toHaveLength(0)
      expect(
         screen.getByText('هنوز هیچ پیامی ثبت نشده است.')
      ).toBeInTheDocument()
   })
})

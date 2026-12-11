/**
 * The two creation pages.
 *
 * They are thin: a header, a card, and a client component. The point of a test
 * here is not the markup — it is that the page *renders at all* under the
 * server translator, and that it hands the back link to the list it belongs to.
 * A page like this has no branches to get wrong, and pretending otherwise
 * produces a test that asserts the translation file against itself.
 */
import NewOwnerPage from '@/app/admin/(dashboard)/users/owners/new/page'
import NewUserPage from '@/app/admin/(dashboard)/users/new/page'
import { render, screen } from '@testing-library/react'

/* Both pages render a client form that calls `useRouter`; the support mock is
   the same one the other page tests use, so the two suites cannot drift. */
vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   return { ...actual, ...(await import('../support/navigation')) }
})

vi.mock('next-intl/server', () => ({
   getTranslations: () =>
      Promise.resolve((key: string) => {
         const messages: Record<string, string> = {
            createTitle: 'کاربر جدید',
            createDescription: 'افزودن مشتری از پنل مدیریت.',
            inviteTitle: 'دعوت مدیر',
            inviteDescription: 'ساخت حساب مدیر بدون تعیین رمز.',
            backToList: 'بازگشت به فهرست',
         }
         return messages[key] ?? key
      }),
}))

describe('the customer creation page', () => {
   it('titles the page and offers a way back', async () => {
      render(await NewUserPage())

      expect(screen.getByRole('heading', { name: 'کاربر جدید' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /بازگشت به فهرست/ })).toHaveAttribute(
         'href',
         '/admin/users'
      )
   })
})

describe('the administrator invitation page', () => {
   it('titles the page and offers a way back', async () => {
      render(await NewOwnerPage())

      expect(screen.getByRole('heading', { name: 'دعوت مدیر' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /بازگشت به فهرست/ })).toHaveAttribute(
         'href',
         '/admin/users'
      )
   })
})

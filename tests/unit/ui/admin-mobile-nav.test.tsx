import { AdminMobileNav } from '@/components/admin/mobile-nav'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { usePathname } from 'next/navigation'

import { stubLocation } from '../support/location'

const themeMock = {
   theme: 'light',
   resolvedTheme: 'light',
   setTheme: vi.fn(),
}

vi.mock('next-themes', () => ({ useTheme: () => themeMock }))

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})

/**
 * The mobile menu is a drawer now, not an expanding panel in the header. These
 * assertions follow the behaviour that changed: the trigger is labelled
 * open/closed, the drawer is a modal dialog over a scrim, and closing it is
 * possible from the scrim as well as from the links.
 */
describe('admin mobile navigation', () => {
   afterEach(() => {
      vi.mocked(usePathname).mockReturnValue('/')
      document.body.style.overflow = ''
      themeMock.setTheme.mockClear()
      themeMock.theme = 'light'
   })

   it('opens a modal drawer and closes it again from its own close button', async () => {
      const user = userEvent.setup()

      render(<AdminMobileNav />)

      const trigger = screen.getByRole('button', { name: 'باز کردن منو' })
      expect(trigger).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      await user.click(trigger)

      expect(trigger).toHaveAttribute('aria-expanded', 'true')
      const drawer = screen.getByRole('dialog', { name: 'بخش‌های پنل مدیریت' })
      expect(within(drawer).getByRole('link', { name: 'بنرها' })).toBeInTheDocument()
      expect(
         within(drawer).getByRole('link', { name: 'کدهای تخفیف' })
      ).toBeInTheDocument()

      /* Two controls carry this label: the trigger (now closed) and the
         drawer's own X. The drawer's is the one inside the dialog. */
      await user.click(
         within(drawer).getByRole('button', { name: 'بستن منو' })
      )

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(trigger).toHaveAttribute('aria-expanded', 'false')
   })

   it('portals the drawer to the body, out of the topbar', async () => {
      /* This is the regression guard for a bug no behavioural test could catch:
         the topbar carries `backdrop-blur-xl`, and `backdrop-filter` establishes
         a containing block for fixed descendants. The drawer stayed `fixed
         inset-0` but resolved its inset against the 56px header, so it rendered
         390x55 — a strip of links under the topbar — while every jsdom assertion
         still passed, because jsdom has no layout. The portal is the fix, and
         "the dialog is not inside the component's own container" is what can be
         asserted without a renderer. */
      const user = userEvent.setup()
      const { container } = render(<AdminMobileNav />)

      await user.click(screen.getByRole('button', { name: 'باز کردن منو' }))

      const drawer = screen.getByRole('dialog')
      expect(drawer.parentElement).toBe(document.body)
      /* And specifically not inside the tree that mounts the trigger. */
      expect(container.contains(drawer)).toBe(false)
   })

   it('pins the drawer to the inline-start edge, which is the right in RTL', async () => {
      /* This is the assertion jsdom *can* make about a physical side: the class
         list. It was `end-0`, and in RTL `end` is the left — so the drawer slid
         in from the wrong side of the screen. Nothing measured it, because the
         button, the dialog and its links all behaved identically either way.
         `border-e` follows the same edge: the border sits on the inner side,
         facing the page, not on the outer edge against the screen. */
      const user = userEvent.setup()
      render(<AdminMobileNav />)

      await user.click(screen.getByRole('button', { name: 'باز کردن منو' }))

      const drawer = screen.getByRole('dialog')
      const panel = drawer.querySelector('#admin-mobile-nav')
      expect(panel).not.toBeNull()

      expect(panel?.className).toContain('start-0')
      expect(panel?.className).not.toContain('end-0')
      expect(panel?.className).toContain('border-e')
      expect(panel?.className).not.toContain('border-s')
   })

   it('offers the theme picker on a phone, where the rail is hidden', async () => {
      /* The picker lived only in the sidebar's account menu, and the sidebar is
         `max-lg:hidden`. On a phone there was no way to change the theme at
         all — the control did not exist, so no test could fail for it. */
      const user = userEvent.setup()
      render(<AdminMobileNav />)

      await user.click(screen.getByRole('button', { name: 'باز کردن منو' }))

      const drawer = screen.getByRole('dialog')
      const theme = within(drawer).getByRole('group', { name: 'تغییر پوسته' })

      expect(
         within(theme).getByRole('menuitemradio', { name: 'روشن' })
      ).toHaveAttribute('aria-checked', 'true')

      await user.click(within(theme).getByRole('menuitemradio', { name: 'تیره' }))
      expect(themeMock.setTheme).toHaveBeenCalledWith('dark')
   })

   it('marks «سیستم» when the stored choice is system, not the resolved one', async () => {
      /* `resolvedTheme` is only ever light or dark, so comparing against it
         left every option unchecked — the bug the sidebar had. */
      themeMock.theme = 'system'
      themeMock.resolvedTheme = 'dark'
      const user = userEvent.setup()
      render(<AdminMobileNav />)

      await user.click(screen.getByRole('button', { name: 'باز کردن منو' }))

      const theme = within(screen.getByRole('dialog')).getByRole('group', {
         name: 'تغییر پوسته',
      })
      expect(
         within(theme).getByRole('menuitemradio', { name: 'سیستم' })
      ).toHaveAttribute('aria-checked', 'true')
      expect(
         within(theme).getByRole('menuitemradio', { name: 'تیره' })
      ).toHaveAttribute('aria-checked', 'false')
   })

   it('shows who is signed in and asks before signing out', async () => {
      const user = userEvent.setup()
      render(
         <AdminMobileNav
            user={{ name: 'مدیر فروشگاه', email: 'admin@avalunashop.test' }}
         />
      )

      await user.click(screen.getByRole('button', { name: 'باز کردن منو' }))

      const drawer = screen.getByRole('dialog')
      expect(within(drawer).getByText('مدیر فروشگاه')).toBeInTheDocument()
      expect(within(drawer).getByText('admin@avalunashop.test')).toBeInTheDocument()

      /* Signing out is destructive and irreversible from this screen, so it
         goes through the same confirmation the desktop menu uses — the two must
         not drift apart. */
      await user.click(within(drawer).getByRole('button', { name: 'خروج' }))

      expect(
         screen.getByRole('dialog', { name: 'خروج از پنل' })
      ).toBeInTheDocument()
   })

   it('signs out from the drawer and reloads', async () => {
      /* The whole point of putting «خروج» here: before it, a phone had no way
         out of the panel at all. This drives the confirmation through to the
         request, so the shared logout hook is exercised from this surface too. */
      const user = userEvent.setup()
      const fetchMock = vi.fn(() =>
         Promise.resolve(new Response('{}', { status: 200 }))
      )
      vi.stubGlobal('fetch', fetchMock)
      const reload = vi.fn()
      stubLocation({ reload })

      try {
         render(<AdminMobileNav user={{ name: 'مدیر', email: 'a@b.test' }} />)
         await user.click(screen.getByRole('button', { name: 'باز کردن منو' }))
         await user.click(
            within(screen.getByRole('dialog')).getByRole('button', {
               name: 'خروج',
            })
         )

         const confirm = await screen.findByRole('dialog', {
            name: 'خروج از پنل',
         })
         await user.click(
            within(confirm).getByRole('button', { name: 'خروج' })
         )

         await waitFor(() => {
            expect(fetchMock).toHaveBeenCalledWith('/api/admin/auth/logout', {
               method: 'POST',
               headers: { 'Content-Type': 'application/json' },
               body: '{}',
               cache: 'no-store',
            })
         })
         await waitFor(() => {
            expect(reload).toHaveBeenCalled()
         })
      } finally {
         vi.unstubAllGlobals()
      }
   })

   it('closes on Escape and restores page scrolling', async () => {
      const user = userEvent.setup()

      render(<AdminMobileNav />)
      await user.click(screen.getByRole('button', { name: 'باز کردن منو' }))

      /* The page behind the drawer must not scroll while it is open. */
      expect(document.body.style.overflow).toBe('hidden')

      await user.keyboard('{Escape}')

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(document.body.style.overflow).toBe('')
   })

   it('closes when the scrim is clicked', async () => {
      const user = userEvent.setup()

      render(<AdminMobileNav />)
      await user.click(screen.getByRole('button', { name: 'باز کردن منو' }))

      await user.click(screen.getByRole('button', { name: 'بستن' }))

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
   })

   it('marks the current section, groups the rest, and closes after a tap', async () => {
      vi.mocked(usePathname).mockReturnValue('/admin/orders')
      const user = userEvent.setup()

      render(<AdminMobileNav />)
      await user.click(screen.getByRole('button', { name: 'باز کردن منو' }))

      const drawer = screen.getByRole('dialog')
      const ordersLink = within(drawer).getByRole('link', { name: 'سفارش‌ها' })
      expect(ordersLink).toHaveAttribute('aria-current', 'page')
      expect(
         within(drawer).getByRole('link', { name: 'محصولات' })
      ).not.toHaveAttribute('aria-current')

      /* Groups are labelled, so ten items are not one undifferentiated list.
         Scoped to the <nav>: «سیستم» is both a group heading and a theme
         option, and an unscoped query matches both. */
      const nav = within(drawer).getByRole('navigation')
      expect(within(nav).getByText('فروش')).toBeInTheDocument()
      expect(within(nav).getByText('کاتالوگ')).toBeInTheDocument()
      expect(within(nav).getByText('بازاریابی')).toBeInTheDocument()
      expect(within(nav).getByText('سیستم')).toBeInTheDocument()

      await user.click(ordersLink)

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
   })
})

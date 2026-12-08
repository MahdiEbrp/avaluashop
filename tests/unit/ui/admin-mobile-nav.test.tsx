import { AdminMobileNav } from '@/components/admin/mobile-nav'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { usePathname } from 'next/navigation'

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

      /* Groups are labelled, so ten items are not one undifferentiated list. */
      expect(within(drawer).getByText('فروش')).toBeInTheDocument()
      expect(within(drawer).getByText('کاتالوگ')).toBeInTheDocument()
      expect(within(drawer).getByText('بازاریابی')).toBeInTheDocument()
      expect(within(drawer).getByText('سیستم')).toBeInTheDocument()

      await user.click(ordersLink)

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
   })
})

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

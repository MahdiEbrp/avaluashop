import { AdminMobileNav } from '@/components/admin/mobile-nav'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { usePathname } from 'next/navigation'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})

describe('admin mobile navigation', () => {
   afterEach(() => {
      vi.mocked(usePathname).mockReturnValue('/')
   })

   it('stays collapsed until the toggle is pressed, then closes again', async () => {
      const user = userEvent.setup()

      render(<AdminMobileNav />)

      const toggle = screen.getByRole('button', {
         name: 'باز و بسته کردن منوی پنل',
      })
      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      expect(
         screen.queryByRole('link', { name: 'بنرها' })
      ).not.toBeInTheDocument()

      await user.click(toggle)

      expect(toggle).toHaveAttribute('aria-expanded', 'true')
      expect(
         screen.getByRole('link', { name: 'بنرها' })
      ).toBeInTheDocument()
      expect(
         screen.getByRole('link', { name: 'کدهای تخفیف' })
      ).toBeInTheDocument()

      await user.click(toggle)

      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      expect(
         screen.queryByRole('link', { name: 'بنرها' })
      ).not.toBeInTheDocument()
   })

   it('highlights the current section and collapses after tapping a link', async () => {
      vi.mocked(usePathname).mockReturnValue('/admin/orders')
      const user = userEvent.setup()

      render(<AdminMobileNav />)

      await user.click(
         screen.getByRole('button', { name: 'باز و بسته کردن منوی پنل' })
      )

      const ordersLink = screen.getByRole('link', { name: 'سفارش‌ها' })
      expect(ordersLink).toHaveClass('font-semibold')
      expect(
         screen.getByRole('link', { name: 'محصولات' })
      ).not.toHaveClass('font-semibold')

      await user.click(ordersLink)

      expect(
         screen.queryByRole('link', { name: 'سفارش‌ها' })
      ).not.toBeInTheDocument()
   })
})

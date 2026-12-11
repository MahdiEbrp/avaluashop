import { SegmentTabs } from '@/app/admin/(dashboard)/users/components/segment-tabs'
import { render, screen } from '@testing-library/react'

import { useSearchParams } from '../support/navigation'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})

const counts = { all: 1234, customers: 1200, admins: 34, banned: 5 }

const renderTabs = (query = '', active: 'all' | 'customer' | 'admin' | 'banned' = 'all') => {
   vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams(query))
   return render(<SegmentTabs active={active} counts={counts} />)
}

describe('users segment tabs', () => {
   it('shows the four segments with their counts', () => {
      renderTabs()

      for (const label of ['همه', 'مشتری', 'مدیر', 'مسدود']) {
         expect(screen.getByText(label)).toBeInTheDocument()
      }
      /* Persian digits and grouping: 1,234 reads ۱٬۲۳۴, not 1234. */
      expect(screen.getByText('۱٬۲۳۴')).toBeInTheDocument()
      expect(screen.getByText('۳۴')).toBeInTheDocument()
   })

   it('marks the active segment for both sight and screen readers', () => {
      renderTabs('type=admin', 'admin')

      const active = screen.getByRole('link', { name: /مدیر/ })
      expect(active).toHaveAttribute('aria-current', 'page')

      const inactive = screen.getByRole('link', { name: /مشتری/ })
      expect(inactive).not.toHaveAttribute('aria-current')
   })

   it('drops `type` from the URL for "all"', () => {
      renderTabs('type=customer&page=3', 'customer')

      /* `type=all` and no `type` would be two URLs for one page. */
      expect(screen.getByRole('link', { name: /همه/ })).toHaveAttribute(
         'href',
         '/admin/users'
      )
      expect(screen.getByRole('link', { name: /مدیر/ })).toHaveAttribute(
         'href',
         '/admin/users?type=admin'
      )
   })

   it('resets to the first page when the segment changes', () => {
      renderTabs('type=customer&page=4', 'customer')

      /* Page 4 of "customers" is not page 4 of "banned"; keeping it would show
         an empty page and look like a bug in the filter. */
      for (const link of screen.getAllByRole('link')) {
         expect(link.getAttribute('href')).not.toContain('page=')
      }
   })

   it('keeps the search term across segments', () => {
      renderTabs('q=سارا&type=customer', 'customer')

      expect(screen.getByRole('link', { name: /مسدود/ })).toHaveAttribute(
         'href',
         '/admin/users?q=%D8%B3%D8%A7%D8%B1%D8%A7&type=banned'
      )
   })

   it('says which term is being searched', () => {
      vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams('q=سارا'))
      render(<SegmentTabs active="all" counts={counts} search="سارا" />)

      expect(screen.getByText(/سارا/)).toBeInTheDocument()
   })
})

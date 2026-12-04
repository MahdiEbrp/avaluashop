import { CodeFilters } from '@/app/admin/(dashboard)/codes/components/filters'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { routerMock } from '../support/navigation'

let currentSearchParams = new URLSearchParams()

vi.mock('next/navigation', async () => {
   const navigation = await import('../support/navigation')

   return {
      ...navigation,
      useRouter: () => routerMock,
      useSearchParams: () => currentSearchParams,
   }
})

const user = () => userEvent.setup({ pointerEventsCheck: 0 })

const filtersTrigger = () =>
   screen.getByRole('button', { name: 'فیلتر کدهای تخفیف' })

/** Opens the collapsed filter card unless a filter is already active in the URL. */
async function openFilters() {
   if (filtersTrigger().getAttribute('aria-expanded') === 'false') {
      await user().click(filtersTrigger())
   }
}

beforeEach(() => {
   currentSearchParams = new URLSearchParams()
   routerMock.push.mockClear()
})

describe('CodeFilters', () => {
   it('pushes the search query on submit', async () => {
      render(<CodeFilters />)
      await openFilters()

      await user().type(
         screen.getByRole('textbox', { name: 'جستجو در کدها' }),
         '  WINTER  '
      )
      await user().click(screen.getByRole('button', { name: /اعمال فیلترها/ }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/codes?q=WINTER')
   })

   it('pushes the status filter into the query string', async () => {
      render(<CodeFilters />)
      await openFilters()

      await user().click(screen.getByRole('combobox', { name: 'وضعیت' }))
      await user().click(
         await screen.findByRole('option', { name: 'تمام‌شده' })
      )

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/codes?status=exhausted'
      )
   })

   it('pushes the chosen sort and drops it when the default is picked', async () => {
      currentSearchParams = new URLSearchParams('sort=percent_desc')
      render(<CodeFilters />)

      await user().click(screen.getByRole('combobox', { name: 'مرتب‌سازی' }))
      await user().click(await screen.findByRole('option', { name: 'جدیدترین' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/codes')
   })

   it.each([
      { label: 'وضعیت', param: 'status=active' },
      { label: 'مرتب‌سازی', param: 'sort=percent_asc' },
   ])('clears the $label when its default is picked', async ({ label, param }) => {
      currentSearchParams = new URLSearchParams(param)
      render(<CodeFilters />)

      const defaultOption =
         label === 'وضعیت' ? 'همه' : 'جدیدترین'

      await user().click(screen.getByRole('combobox', { name: label }))
      await user().click(
         await screen.findByRole('option', { name: defaultOption })
      )

      expect(routerMock.push).toHaveBeenCalledWith('/admin/codes')
   })

   it('merges active filters on submit', async () => {
      currentSearchParams = new URLSearchParams(
         'status=active&sort=percent_desc'
      )
      render(<CodeFilters />)

      await user().type(
         screen.getByRole('textbox', { name: 'جستجو در کدها' }),
         'WINTER'
      )
      await user().click(screen.getByRole('button', { name: /اعمال فیلترها/ }))

      const pushed = routerMock.push.mock.calls[0][0] as string

      expect(pushed).toContain('q=WINTER')
      expect(pushed).toContain('status=active')
      expect(pushed).toContain('sort=percent_desc')
   })

   it('normalizes unknown params when a select is touched', async () => {
      currentSearchParams = new URLSearchParams('status=banana&sort=banana')
      render(<CodeFilters />)
      await openFilters()

      expect(screen.getByRole('combobox', { name: 'وضعیت' })).toHaveTextContent(
         'همه'
      )
      expect(
         screen.getByRole('combobox', { name: 'مرتب‌سازی' })
      ).toHaveTextContent('جدیدترین')

      await user().click(screen.getByRole('combobox', { name: 'مرتب‌سازی' }))
      await user().click(
         await screen.findByRole('option', { name: 'بیشترین درصد' })
      )

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/codes?sort=percent_desc'
      )
   })

   it('clears every field', async () => {
      currentSearchParams = new URLSearchParams(
         'q=WINTER&status=active&sort=percent_asc'
      )
      render(<CodeFilters />)

      await user().click(screen.getByRole('button', { name: /پاک‌سازی/ }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/codes')
      expect(
         screen.getByRole('textbox', { name: 'جستجو در کدها' })
      ).toHaveValue('')
   })

   it('starts collapsed and auto-opens with a count chip', () => {
      const { unmount } = render(<CodeFilters />)

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'false')
      expect(
         screen.queryByRole('textbox', { name: 'جستجو در کدها' })
      ).not.toBeInTheDocument()
      unmount()

      currentSearchParams = new URLSearchParams(
         'q=WINTER&status=active&sort=percent_desc'
      )
      render(<CodeFilters />)

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByText('۳ فیلتر فعال')).toBeInTheDocument()
   })
})

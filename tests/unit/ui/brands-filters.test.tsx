import { BrandFilters } from '@/app/admin/(dashboard)/brands/components/filters'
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
   screen.getByRole('button', { name: 'فیلتر برندها' })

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

describe('BrandFilters', () => {
   it('pushes the search query on submit', async () => {
      render(<BrandFilters />)
      await openFilters()

      await user().type(
         screen.getByRole('textbox', { name: 'جستجو در برندها' }),
         '  نایک  '
      )
      await user().click(screen.getByRole('button', { name: /اعمال فیلترها/ }))

      expect(routerMock.push).toHaveBeenCalledWith(
         `/admin/brands?q=${encodeURIComponent('نایک')}`
      )
   })

   it('pushes the products filter into the query string', async () => {
      render(<BrandFilters />)
      await openFilters()

      await user().click(screen.getByRole('combobox', { name: 'محصولات' }))
      await user().click(await screen.findByRole('option', { name: 'بدون محصول' }))

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/brands?products=without'
      )
   })

   it('pushes the chosen sort and drops it when the default is picked', async () => {
      currentSearchParams = new URLSearchParams('sort=products')
      render(<BrandFilters />)

      await user().click(screen.getByRole('combobox', { name: 'مرتب‌سازی' }))
      await user().click(await screen.findByRole('option', { name: 'نام (الفبا)' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/brands')
   })

   it('clears the products filter when «همه» is picked', async () => {
      currentSearchParams = new URLSearchParams('products=with')
      render(<BrandFilters />)

      await user().click(screen.getByRole('combobox', { name: 'محصولات' }))
      await user().click(await screen.findByRole('option', { name: 'همه' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/brands')
   })

   it('merges active filters on submit', async () => {
      currentSearchParams = new URLSearchParams('products=with&sort=products')
      render(<BrandFilters />)

      await user().type(
         screen.getByRole('textbox', { name: 'جستجو در برندها' }),
         'نایک'
      )
      await user().click(screen.getByRole('button', { name: /اعمال فیلترها/ }))

      const pushed = routerMock.push.mock.calls[0][0] as string

      expect(pushed).toContain(`q=${encodeURIComponent('نایک')}`)
      expect(pushed).toContain('products=with')
      expect(pushed).toContain('sort=products')
   })

   it('normalizes unknown params when a select is touched', async () => {
      currentSearchParams = new URLSearchParams('products=banana&sort=banana')
      render(<BrandFilters />)
      await openFilters()

      expect(screen.getByRole('combobox', { name: 'محصولات' })).toHaveTextContent(
         'همه'
      )
      expect(screen.getByRole('combobox', { name: 'مرتب‌سازی' })).toHaveTextContent(
         'نام (الفبا)'
      )

      await user().click(screen.getByRole('combobox', { name: 'مرتب‌سازی' }))
      await user().click(
         await screen.findByRole('option', { name: 'بیشترین محصول' })
      )

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/brands?sort=products'
      )
   })

   it('clears every field', async () => {
      currentSearchParams = new URLSearchParams('q=نایک&products=with&sort=products')
      render(<BrandFilters />)

      await user().click(screen.getByRole('button', { name: /پاک‌سازی/ }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/brands')
      expect(
         screen.getByRole('textbox', { name: 'جستجو در برندها' })
      ).toHaveValue('')
   })

   it('starts collapsed and auto-opens with a count chip', () => {
      const { unmount } = render(<BrandFilters />)

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'false')
      expect(
         screen.queryByRole('textbox', { name: 'جستجو در برندها' })
      ).not.toBeInTheDocument()
      unmount()

      currentSearchParams = new URLSearchParams('q=نایک&products=with&sort=products')
      render(<BrandFilters />)

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByText('۳ فیلتر فعال')).toBeInTheDocument()
   })
})

import { CategoryFilters } from '@/app/admin/(dashboard)/categories/components/filters'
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
   screen.getByRole('button', { name: 'فیلتر دسته‌بندی‌ها' })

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

describe('CategoryFilters', () => {
   it('pushes the search query on submit', async () => {
      render(<CategoryFilters />)
      await openFilters()

      await user().type(
         screen.getByRole('textbox', { name: 'جستجو در دسته‌بندی‌ها' }),
         '  زیور  '
      )
      await user().click(screen.getByRole('button', { name: /اعمال فیلترها/ }))

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/categories?q=%D8%B2%DB%8C%D9%88%D8%B1'
      )
   })

   it('pushes the status filter into the query string', async () => {
      render(<CategoryFilters />)
      await openFilters()

      await user().click(screen.getByRole('combobox', { name: 'وضعیت' }))
      await user().click(await screen.findByRole('option', { name: 'غیرفعال' }))

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/categories?status=inactive'
      )
   })

   it('pushes the products filter into the query string', async () => {
      render(<CategoryFilters />)
      await openFilters()

      await user().click(screen.getByRole('combobox', { name: 'محصولات' }))
      await user().click(await screen.findByRole('option', { name: 'دارای محصول' }))

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/categories?products=with'
      )
   })

   it('pushes the chosen sort and drops it when the default is picked', async () => {
      currentSearchParams = new URLSearchParams('sort=title')
      render(<CategoryFilters />)

      await user().click(screen.getByRole('combobox', { name: 'مرتب‌سازی' }))
      await user().click(await screen.findByRole('option', { name: 'ترتیب نمایش' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/categories')
   })

   it.each([
      { label: 'وضعیت', param: 'status=active' },
      { label: 'محصولات', param: 'products=with' },
   ])('clears the $label when «همه» is picked', async ({ label, param }) => {
      currentSearchParams = new URLSearchParams(param)
      render(<CategoryFilters />)

      await user().click(screen.getByRole('combobox', { name: label }))
      await user().click(await screen.findByRole('option', { name: 'همه' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/categories')
   })

   it('merges active filters on submit', async () => {
      currentSearchParams = new URLSearchParams(
         'status=active&products=with&sort=products'
      )
      render(<CategoryFilters />)

      await user().type(
         screen.getByRole('textbox', { name: 'جستجو در دسته‌بندی‌ها' }),
         'کیف'
      )
      await user().click(screen.getByRole('button', { name: /اعمال فیلترها/ }))

      const pushed = routerMock.push.mock.calls[0][0] as string

      expect(pushed).toContain('q=%DA%A9%DB%8C%D9%81')
      expect(pushed).toContain('status=active')
      expect(pushed).toContain('products=with')
      expect(pushed).toContain('sort=products')
   })

   it('normalizes unknown params when a select is touched', async () => {
      currentSearchParams = new URLSearchParams(
         'status=banana&products=banana&sort=banana'
      )
      render(<CategoryFilters />)
      await openFilters()

      expect(screen.getByRole('combobox', { name: 'وضعیت' })).toHaveTextContent('همه')
      expect(screen.getByRole('combobox', { name: 'محصولات' })).toHaveTextContent('همه')
      expect(screen.getByRole('combobox', { name: 'مرتب‌سازی' })).toHaveTextContent(
         'ترتیب نمایش'
      )

      await user().click(screen.getByRole('combobox', { name: 'مرتب‌سازی' }))
      await user().click(await screen.findByRole('option', { name: 'نام (الفبا)' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/categories?sort=title')
   })

   it('clears every field', async () => {
      currentSearchParams = new URLSearchParams(
         'q=کیف&status=active&products=with&sort=title'
      )
      render(<CategoryFilters />)

      await user().click(screen.getByRole('button', { name: /پاک‌سازی/ }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/categories')
      expect(
         screen.getByRole('textbox', { name: 'جستجو در دسته‌بندی‌ها' })
      ).toHaveValue('')
   })

   it('starts collapsed and auto-opens with a count chip', () => {
      const { unmount } = render(<CategoryFilters />)

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'false')
      expect(
         screen.queryByRole('textbox', { name: 'جستجو در دسته‌بندی‌ها' })
      ).not.toBeInTheDocument()
      unmount()

      currentSearchParams = new URLSearchParams(
         'q=کیف&status=active&products=with&sort=title'
      )
      render(<CategoryFilters />)

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByText('۴ فیلتر فعال')).toBeInTheDocument()
   })
})

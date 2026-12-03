import { OrderFilters } from '@/app/admin/(dashboard)/orders/components/filters'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { routerMock } from '../support/navigation'

const searchParams = new URLSearchParams()

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return {
      ...actual,
      ...navigation,
      usePathname: () => '/admin/orders',
      useSearchParams: () => searchParams,
   }
})

const user = () => userEvent.setup({ pointerEventsCheck: 0 })

beforeEach(() => {
   for (const key of new Set(searchParams.keys())) searchParams.delete(key)
   routerMock.push.mockClear()
})

describe('admin order filters', () => {
   it('pushes the payment filter into the query string', async () => {
      render(<OrderFilters />)

      await user().click(screen.getByRole('combobox', { name: 'وضعیت پرداخت' }))
      await user().click(await screen.findByRole('option', { name: 'پرداخت‌شده' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/orders?isPaid=true')
   })

   it('pushes the chosen sort into the query string', async () => {
      render(<OrderFilters />)

      await user().click(screen.getByRole('combobox', { name: 'مرتب‌سازی' }))
      await user().click(await screen.findByRole('option', { name: 'بیشترین مبلغ' }))

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/orders?sort=highest_payable'
      )
   })

   it('drops the sort param when the default ordering is picked', async () => {
      searchParams.set('sort', 'lowest_payable')
      render(<OrderFilters />)

      await user().click(screen.getByRole('combobox', { name: 'مرتب‌سازی' }))
      await user().click(await screen.findByRole('option', { name: 'جدیدترین سفارش' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/orders')
   })

   it('applies the amount range on submit', async () => {
      render(<OrderFilters />)

      await user().type(screen.getByLabelText('حداقل مبلغ'), '1000')
      await user().type(screen.getByLabelText('حداکثر مبلغ'), '5000')
      await user().click(screen.getByRole('button', { name: /اعمال فیلترها/ }))

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/orders?minPayable=1000&maxPayable=5000'
      )
   })

   it('toggles the advanced row and applies brand/category filters', async () => {
      render(<OrderFilters />)

      const toggle = screen.getByRole('button', { name: /فیلتر پیشرفته/ })
      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      await user().click(toggle)
      expect(toggle).toHaveAttribute('aria-expanded', 'true')

      await user().type(screen.getByLabelText('برند'), 'Acme')
      await user().type(screen.getByLabelText('دسته‌بندی'), 'Shoes')
      await user().click(screen.getByRole('button', { name: /اعمال فیلترها/ }))

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/orders?brand=Acme&category=Shoes'
      )
   })

   it('keeps the advanced row open when the URL carries a brand filter', () => {
      searchParams.set('brand', 'Acme')
      render(<OrderFilters />)

      expect(
         screen.getByRole('button', { name: /فیلتر پیشرفته/ })
      ).toHaveAttribute('aria-expanded', 'true')
   })

   it('normalizes unknown query values and preserves a userId filter', async () => {
      searchParams.set('userId', 'u1')
      searchParams.set('isPaid', 'banana')
      searchParams.set('sort', 'banana')
      render(<OrderFilters />)

      expect(
         screen.getByRole('combobox', { name: 'وضعیت پرداخت' })
      ).toHaveTextContent('همه')

      await user().click(screen.getByRole('combobox', { name: 'مرتب‌سازی' }))
      await user().click(await screen.findByRole('option', { name: 'کمترین مبلغ' }))

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/orders?userId=u1&sort=lowest_payable'
      )
   })

   it('clears an active payment filter when «همه» is picked', async () => {
      searchParams.set('isPaid', 'false')
      render(<OrderFilters />)

      await user().click(screen.getByRole('combobox', { name: 'وضعیت پرداخت' }))
      await user().click(await screen.findByRole('option', { name: 'همه' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/orders')
   })

   it('keeps an active payment filter when the sort changes', async () => {
      searchParams.set('isPaid', 'true')
      searchParams.set('sort', 'lowest_payable')
      render(<OrderFilters />)

      await user().click(screen.getByRole('combobox', { name: 'مرتب‌سازی' }))
      await user().click(await screen.findByRole('option', { name: 'بیشترین مبلغ' }))

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/orders?isPaid=true&sort=highest_payable'
      )
   })

   it('clears every filter and keeps only the userId', async () => {
      searchParams.set('userId', 'u1')
      searchParams.set('isPaid', 'true')
      searchParams.set('sort', 'highest_payable')
      searchParams.set('minPayable', '100')
      searchParams.set('maxPayable', '900')
      searchParams.set('brand', 'Acme')
      searchParams.set('category', 'Shoes')
      render(<OrderFilters />)

      await user().click(screen.getByRole('button', { name: /پاک‌سازی/ }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/orders?userId=u1')
      expect(screen.getByLabelText('حداقل مبلغ')).toHaveValue(null)
      expect(screen.getByLabelText('برند')).toHaveValue('')
   })

   it('clears to a bare /admin/orders when there is no userId to keep', async () => {
      searchParams.set('isPaid', 'false')
      render(<OrderFilters />)

      await user().click(screen.getByRole('button', { name: /پاک‌سازی/ }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/orders')
   })

   it('submits a bare /admin/orders when every field is empty', async () => {
      render(<OrderFilters />)

      await user().click(screen.getByRole('button', { name: /اعمال فیلترها/ }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/orders')
   })
})

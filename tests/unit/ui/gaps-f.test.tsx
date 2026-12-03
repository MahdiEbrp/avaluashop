import { OrderFilters } from '@/app/admin/(dashboard)/orders/components/filters'
import { fireEvent, render, screen } from '@testing-library/react'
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

   it('applies name / order number / date range / amounts on submit', async () => {
      render(<OrderFilters />)

      await user().type(screen.getByLabelText('نام کاربر'), 'علی')
      await user().type(screen.getByLabelText('شماره سفارش'), '۴۲')
      fireEvent.change(screen.getByLabelText('از تاریخ'), {
         target: { value: '2026-11-01' },
      })
      fireEvent.change(screen.getByLabelText('تا تاریخ'), {
         target: { value: '2026-12-01' },
      })
      await user().type(screen.getByLabelText('حداقل مبلغ'), '1000')
      await user().type(screen.getByLabelText('حداکثر مبلغ'), '5000')
      await user().click(screen.getByRole('button', { name: /اعمال فیلترها/ }))

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/orders?q=%D8%B9%D9%84%DB%8C&number=42&from=2026-11-01&to=2026-12-01&minPayable=1000&maxPayable=5000'
      )
   })

   it('hydrates every field from the URL and keeps a userId deep link', async () => {
      searchParams.set('userId', 'u1')
      searchParams.set('q', 'علی')
      searchParams.set('number', '42')
      searchParams.set('from', '2026-11-01')
      searchParams.set('to', '2026-12-01')
      render(<OrderFilters />)

      expect(screen.getByLabelText('نام کاربر')).toHaveValue('علی')
      expect(screen.getByLabelText('شماره سفارش')).toHaveValue('42')
      expect(screen.getByLabelText('از تاریخ')).toHaveValue('2026-11-01')

      await user().click(screen.getByRole('button', { name: /اعمال فیلترها/ }))

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/orders?userId=u1&q=%D8%B9%D9%84%DB%8C&number=42&from=2026-11-01&to=2026-12-01'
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

   it('clears every field and keeps only the userId', async () => {
      searchParams.set('userId', 'u1')
      searchParams.set('isPaid', 'true')
      searchParams.set('sort', 'highest_payable')
      searchParams.set('q', 'علی')
      searchParams.set('number', '42')
      searchParams.set('from', '2026-11-01')
      searchParams.set('to', '2026-12-01')
      searchParams.set('minPayable', '100')
      searchParams.set('maxPayable', '900')
      render(<OrderFilters />)

      await user().click(screen.getByRole('button', { name: /پاک‌سازی/ }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/orders?userId=u1')
      expect(screen.getByLabelText('نام کاربر')).toHaveValue('')
      expect(screen.getByLabelText('شماره سفارش')).toHaveValue('')
      expect(screen.getByLabelText('از تاریخ')).toHaveValue('')
      expect(screen.getByLabelText('حداقل مبلغ')).toHaveValue(null)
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

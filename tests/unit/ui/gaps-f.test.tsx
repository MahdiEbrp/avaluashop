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

const filtersTrigger = () =>
   screen.getByRole('button', { name: 'فیلتر سفارش‌ها' })

/** Opens the collapsed filter card unless a filter is already active in the URL. */
async function openFilters() {
   if (filtersTrigger().getAttribute('aria-expanded') === 'false') {
      await user().click(filtersTrigger())
   }
}

beforeEach(() => {
   for (const key of new Set(searchParams.keys())) searchParams.delete(key)
   routerMock.push.mockClear()
})

describe('admin order filters', () => {
   it('pushes the payment filter into the query string', async () => {
      render(<OrderFilters />)
      await openFilters()

      await user().click(screen.getByRole('combobox', { name: 'وضعیت پرداخت' }))
      await user().click(
         await screen.findByRole('option', { name: 'پرداخت‌شده' })
      )

      expect(routerMock.push).toHaveBeenCalledWith('/admin/orders?isPaid=true')
   })

   it('pushes the chosen sort into the query string', async () => {
      render(<OrderFilters />)
      await openFilters()

      await user().click(screen.getByRole('combobox', { name: 'مرتب‌سازی' }))
      await user().click(
         await screen.findByRole('option', { name: 'بیشترین مبلغ' })
      )

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/orders?sort=highest_payable'
      )
   })

   it('drops the sort param when the default ordering is picked', async () => {
      searchParams.set('sort', 'lowest_payable')
      render(<OrderFilters />)
      await openFilters()

      await user().click(screen.getByRole('combobox', { name: 'مرتب‌سازی' }))
      await user().click(
         await screen.findByRole('option', { name: 'جدیدترین سفارش' })
      )

      expect(routerMock.push).toHaveBeenCalledWith('/admin/orders')
   })

   it('applies name / order number / date range / amounts on submit', async () => {
      render(<OrderFilters />)
      await openFilters()

      await user().type(screen.getByLabelText('نام کاربر'), 'علی')
      await user().type(screen.getByLabelText('شماره سفارش'), '۴۲')

      /* Jalali calendar: pick 1 آذر and 5 آذر (both safely in the past). */
      await user().click(screen.getByRole('button', { name: 'بازه تاریخ' }))
      await user().click(await screen.findByRole('button', { name: '۱' }))
      await user().click(screen.getByRole('button', { name: '۵' }))
      await user().click(screen.getByRole('button', { name: 'اعمال' }))

      await user().type(screen.getByLabelText('حداقل مبلغ'), '1000')
      await user().type(screen.getByLabelText('حداکثر مبلغ'), '5000')
      await user().click(screen.getByRole('button', { name: /اعمال فیلترها/ }))

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/orders?q=%D8%B9%D9%84%DB%8C&number=42&from=2026-11-22&to=2026-11-26&minPayable=1000&maxPayable=5000'
      )
   })

   it('hydrates every field from the URL and keeps a userId deep link', async () => {
      searchParams.set('userId', 'u1')
      searchParams.set('q', 'علی')
      searchParams.set('number', '42')
      searchParams.set('from', '2026-11-22')
      searchParams.set('to', '2026-11-26')
      render(<OrderFilters />)
      await openFilters()

      expect(screen.getByLabelText('نام کاربر')).toHaveValue('علی')
      expect(screen.getByLabelText('شماره سفارش')).toHaveValue('42')
      expect(
         screen.getByRole('button', { name: 'بازه تاریخ' })
      ).toHaveTextContent('۱ آذر ۱۴۰۵ – ۵ آذر ۱۴۰۵')

      await user().click(screen.getByRole('button', { name: /اعمال فیلترها/ }))

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/orders?userId=u1&q=%D8%B9%D9%84%DB%8C&number=42&from=2026-11-22&to=2026-11-26'
      )
   })

   it('shows a partial jalali label when the URL carries only one date bound', async () => {
      searchParams.set('from', '2026-11-22')
      const { unmount } = render(<OrderFilters />)
      await openFilters()
      expect(
         screen.getByRole('button', { name: 'بازه تاریخ' })
      ).toHaveTextContent('از ۱ آذر ۱۴۰۵')
      unmount()

      for (const key of new Set(searchParams.keys())) searchParams.delete(key)
      searchParams.set('to', '2026-11-26')
      render(<OrderFilters />)
      await openFilters()
      expect(
         screen.getByRole('button', { name: 'بازه تاریخ' })
      ).toHaveTextContent('تا ۵ آذر ۱۴۰۵')
   })

   it('clears an active payment filter when «همه» is picked', async () => {
      searchParams.set('isPaid', 'false')
      render(<OrderFilters />)
      await openFilters()

      await user().click(screen.getByRole('combobox', { name: 'وضعیت پرداخت' }))
      await user().click(await screen.findByRole('option', { name: 'همه' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/orders')
   })

   it('keeps an active payment filter when the sort changes', async () => {
      searchParams.set('isPaid', 'true')
      searchParams.set('sort', 'lowest_payable')
      render(<OrderFilters />)
      await openFilters()

      await user().click(screen.getByRole('combobox', { name: 'مرتب‌سازی' }))
      await user().click(
         await screen.findByRole('option', { name: 'بیشترین مبلغ' })
      )

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/orders?isPaid=true&sort=highest_payable'
      )
   })

   it('normalizes unknown query values and preserves a userId filter', async () => {
      searchParams.set('userId', 'u1')
      searchParams.set('isPaid', 'banana')
      searchParams.set('sort', 'banana')
      render(<OrderFilters />)
      await openFilters()

      expect(
         screen.getByRole('combobox', { name: 'وضعیت پرداخت' })
      ).toHaveTextContent('همه')

      await user().click(screen.getByRole('combobox', { name: 'مرتب‌سازی' }))
      await user().click(
         await screen.findByRole('option', { name: 'کمترین مبلغ' })
      )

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
      searchParams.set('from', '2026-11-22')
      searchParams.set('to', '2026-11-26')
      searchParams.set('minPayable', '100')
      searchParams.set('maxPayable', '900')
      render(<OrderFilters />)
      await openFilters()

      await user().click(screen.getByRole('button', { name: /پاک‌سازی/ }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/orders?userId=u1')
      expect(screen.getByLabelText('نام کاربر')).toHaveValue('')
      expect(screen.getByLabelText('شماره سفارش')).toHaveValue('')
      expect(
         screen.getByRole('button', { name: 'بازه تاریخ' })
      ).toHaveTextContent('انتخاب بازه…')
      expect(screen.getByLabelText('حداقل مبلغ')).toHaveValue(null)
   })

   it('clears to a bare /admin/orders when there is no userId to keep', async () => {
      searchParams.set('isPaid', 'false')
      render(<OrderFilters />)
      await openFilters()

      await user().click(screen.getByRole('button', { name: /پاک‌سازی/ }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/orders')
   })

   it('submits a bare /admin/orders when every field is empty', async () => {
      render(<OrderFilters />)
      await openFilters()

      await user().click(screen.getByRole('button', { name: /اعمال فیلترها/ }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/orders')
   })

   it('starts collapsed and reveals the fields only after opening', async () => {
      render(<OrderFilters />)

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
      expect(
         screen.queryByRole('button', { name: /اعمال فیلترها/ })
      ).not.toBeInTheDocument()

      await user().click(filtersTrigger())

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'true')
      expect(
         screen.getByRole('textbox', { name: 'نام کاربر' })
      ).toBeInTheDocument()

      await user().click(filtersTrigger())

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
   })

   it('auto-opens with a count chip while filters are active in the URL', () => {
      searchParams.set('isPaid', 'true')
      searchParams.set('sort', 'lowest_payable')
      render(<OrderFilters />)

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByText('۲ فیلتر فعال')).toBeInTheDocument()
      expect(
         screen.getByRole('textbox', { name: 'نام کاربر' })
      ).toBeInTheDocument()
   })

   it('does not treat a userId deep link as an active filter', () => {
      searchParams.set('userId', 'u1')
      render(<OrderFilters />)

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByText(/فیلتر فعال/)).not.toBeInTheDocument()
   })

   it('lets the user collapse the card even while filters stay active', async () => {
      searchParams.set('isPaid', 'true')
      render(<OrderFilters />)

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'true')
      await user().click(filtersTrigger())

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
      /* The chip keeps signaling that a filter is still active. */
      expect(screen.getByText('۱ فیلتر فعال')).toBeInTheDocument()
   })

   it('re-opens automatically when the active state flips to active', async () => {
      const { rerender } = render(<OrderFilters />)

      /* Manually open the empty card; the manual choice must not survive
         the transition to "filters are active". */
      await user().click(filtersTrigger())
      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'true')

      searchParams.set('isPaid', 'true')
      rerender(<OrderFilters />)

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByText('۱ فیلتر فعال')).toBeInTheDocument()
   })
})

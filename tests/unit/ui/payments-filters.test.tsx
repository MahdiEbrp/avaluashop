import { PaymentFilters } from '@/app/admin/(dashboard)/payments/components/filters'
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
   screen.getByRole('button', { name: 'فیلتر پرداخت‌ها' })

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

describe('PaymentFilters', () => {
   it('pushes the chosen status into the query string', async () => {
      render(<PaymentFilters />)
      await openFilters()

      await user().click(screen.getByRole('combobox', { name: 'وضعیت' }))
      await user().click(await screen.findByRole('option', { name: 'موفق' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/payments?status=Paid')
   })

   it('pushes the chosen sort into the query string', async () => {
      render(<PaymentFilters />)
      await openFilters()

      await user().click(screen.getByRole('combobox', { name: 'مرتب‌سازی' }))
      await user().click(await screen.findByRole('option', { name: 'بیشترین مبلغ' }))

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/payments?sort=highest_payable'
      )
   })

   it('drops the sort param when the default ordering is picked', async () => {
      currentSearchParams = new URLSearchParams('sort=lowest_payable')
      render(<PaymentFilters />)
      await openFilters()

      await user().click(screen.getByRole('combobox', { name: 'مرتب‌سازی' }))
      await user().click(await screen.findByRole('option', { name: 'جدیدترین پرداخت' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/payments')
   })

   it('applies name / number / amount filters on submit', async () => {
      render(<PaymentFilters />)
      await openFilters()

      await user().type(screen.getByLabelText('نام کاربر'), 'علی')
      await user().type(screen.getByLabelText('شماره پرداخت'), '۴۲')
      await user().type(screen.getByLabelText('حداقل مبلغ'), '1000')
      await user().type(screen.getByLabelText('حداکثر مبلغ'), '5000')
      await user().click(screen.getByRole('button', { name: /اعمال فیلترها/ }))

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/payments?q=%D8%B9%D9%84%DB%8C&number=42&minAmount=1000&maxAmount=5000'
      )
   })

   it('applies the jalali date range on submit', async () => {
      render(<PaymentFilters />)
      await openFilters()

      await user().click(screen.getByRole('button', { name: 'بازه تاریخ' }))
      await user().click(await screen.findByRole('button', { name: '۱' }))
      await user().click(screen.getByRole('button', { name: '۵' }))
      await user().click(screen.getByRole('button', { name: 'اعمال' }))
      await user().click(screen.getByRole('button', { name: /اعمال فیلترها/ }))

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/payments?from=2026-11-22&to=2026-11-26'
      )
   })

   it('hydrates every field from the URL', async () => {
      currentSearchParams = new URLSearchParams(
         'q=علی&number=42&status=Paid&minAmount=100&maxAmount=900&sort=highest_payable'
      )
      render(<PaymentFilters />)

      expect(screen.getByLabelText('نام کاربر')).toHaveValue('علی')
      expect(screen.getByLabelText('شماره پرداخت')).toHaveValue('42')
      expect(screen.getByRole('combobox', { name: 'وضعیت' })).toHaveTextContent('موفق')

      await user().click(screen.getByRole('button', { name: /اعمال فیلترها/ }))

      const expected = [
         '/admin/payments?q=%D8%B9%D9%84%DB%8C',
         'number=42',
         'status=Paid',
         'sort=highest_payable',
         'minAmount=100',
         'maxAmount=900',
      ].join('&')

      expect(routerMock.push).toHaveBeenCalledWith(expected)
   })

   it('normalizes an unknown status and preserves the rest on submit', async () => {
      currentSearchParams = new URLSearchParams('status=banana&sort=banana')
      render(<PaymentFilters />)
      await openFilters()

      expect(screen.getByRole('combobox', { name: 'وضعیت' })).toHaveTextContent('همه')
      expect(screen.getByRole('combobox', { name: 'مرتب‌سازی' })).toHaveTextContent(
         'جدیدترین پرداخت'
      )

      await user().click(screen.getByRole('button', { name: /اعمال فیلترها/ }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/payments')
   })

   it('clears a previously selected status when «همه» is picked', async () => {
      currentSearchParams = new URLSearchParams('status=Failed')
      render(<PaymentFilters />)

      await user().click(screen.getByRole('combobox', { name: 'وضعیت' }))
      await user().click(await screen.findByRole('option', { name: 'همه' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/payments')
   })

   it('clears every field', async () => {
      currentSearchParams = new URLSearchParams(
         'q=علی&number=42&status=Paid&minAmount=100&maxAmount=900&from=2026-11-22&to=2026-11-26'
      )
      render(<PaymentFilters />)

      await user().click(screen.getByRole('button', { name: /پاک‌سازی/ }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/payments')
      expect(screen.getByLabelText('نام کاربر')).toHaveValue('')
      expect(screen.getByLabelText('شماره پرداخت')).toHaveValue('')
      expect(
         screen.getByRole('button', { name: 'بازه تاریخ' })
      ).toHaveTextContent('انتخاب بازه…')
   })

   it('labels a from-only and a to-only date range', () => {
      currentSearchParams = new URLSearchParams('from=2026-11-22')
      const fromOnly = render(<PaymentFilters />)

      expect(screen.getByRole('button', { name: 'بازه تاریخ' }).textContent).toContain(
         'از '
      )
      fromOnly.unmount()

      currentSearchParams = new URLSearchParams('to=2026-11-26')
      render(<PaymentFilters />)

      expect(screen.getByRole('button', { name: 'بازه تاریخ' }).textContent).toContain(
         'تا '
      )
   })

   it('starts collapsed and shows a count chip for active filters', () => {
      const { unmount } = render(<PaymentFilters />)

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
      unmount()

      currentSearchParams = new URLSearchParams('status=Paid&from=2026-11-22&to=2026-11-26')
      render(<PaymentFilters />)

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByText('۳ فیلتر فعال')).toBeInTheDocument()
   })
})

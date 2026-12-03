import { PaymentTable } from '@/app/admin/(dashboard)/payments/components/table'
import { render, screen } from '@testing-library/react'

const base = {
   id: 'pay1',
   number: 'پرداخت #۱',
   date: '۱۴ اسفند ۱۴۰۴',
   payable: '۱۲۰ تومان',
}

describe('PaymentTable', () => {
   it('renders every status badge', () => {
      render(
         <PaymentTable
            data={[
               { ...base, status: 'Paid' },
               { ...base, id: 'pay2', number: 'پرداخت #۲', status: 'Processing' },
               { ...base, id: 'pay3', number: 'پرداخت #۳', status: 'Failed' },
               { ...base, id: 'pay4', number: 'پرداخت #۴', status: 'Denied' },
            ]}
         />
      )

      expect(screen.getAllByText('موفق').length).toBeGreaterThan(0)
      expect(screen.getAllByText('در حال پردازش').length).toBeGreaterThan(0)
      expect(screen.getAllByText('ناموفق').length).toBeGreaterThan(0)
      expect(screen.getAllByText('رد شده').length).toBeGreaterThan(0)
      /* Desktop table and mobile cards both render the rows. */
      expect(screen.getAllByText('پرداخت #۱').length).toBe(2)
   })

   it('falls back to the raw status label for unknown statuses', () => {
      render(
         <PaymentTable data={[{ ...base, status: 'Custom' }]} />
      )

      expect(screen.getAllByText('Custom').length).toBeGreaterThan(0)
   })

   it('links each row to the payment detail page', () => {
      render(<PaymentTable data={[{ ...base, status: 'Paid' }]} />)

      const links = screen.getAllByRole('link', { name: 'مشاهده پرداخت' })

      expect(links[0]).toHaveAttribute('href', '/admin/payments/pay1')
   })

   it('renders the fresh-store empty state when there is no data and no filter', () => {
      render(<PaymentTable data={[]} />)

      expect(screen.getByText('هنوز پرداختی ثبت نشده')).toBeInTheDocument()
   })

   it('renders the filtered empty state when filters are active', () => {
      render(<PaymentTable data={[]} hasActiveFilters />)

      expect(screen.getByText('پرداختی پیدا نشد')).toBeInTheDocument()
      expect(
         screen.getByRole('link', { name: /پاک‌کردن فیلترها/ })
      ).toHaveAttribute('href', '/admin/payments')
   })
})

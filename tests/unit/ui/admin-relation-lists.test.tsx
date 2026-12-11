/**
 * The three read-only tabs.
 *
 * They exist so an operator can answer «what does this customer see?» without
 * impersonating them. What the tests pin is the part that is easy to get wrong:
 * the *empty state* must name the right thing. Three near-identical components
 * is how the reviews tab ends up saying «این مشتری نشانی ندارد».
 */
import {
   AddressList,
   PaymentList,
   ReviewList,
} from '@/app/admin/(dashboard)/users/[userId]/components/relation-lists'
import { render, screen } from '@testing-library/react'

describe('addresses', () => {
   it('shows the address, city and postal code', () => {
      render(
         <AddressList
            rows={[
               {
                  id: 'a1',
                  address: 'خیابان ولیعصر، پلاک ۱۲',
                  city: 'تهران',
                  postalCode: '1234567890',
                  phone: '09120000000',
                  createdAt: new Date('2026-01-02'),
               },
            ]}
         />
      )

      expect(screen.getByText('خیابان ولیعصر، پلاک ۱۲')).toBeInTheDocument()
      expect(screen.getByText(/تهران/)).toBeInTheDocument()
      expect(screen.getByText(/1234567890/)).toBeInTheDocument()
   })

   it('says «no addresses» when there are none', () => {
      render(<AddressList rows={[]} />)

      expect(
         screen.getByText('این مشتری نشانی ثبت‌شده ندارد.')
      ).toBeInTheDocument()
   })
})

describe('payments', () => {
   it('shows the amount with the gateway’s own status word', () => {
      render(
         <PaymentList
            rows={[
               {
                  id: 'p1',
                  number: 7,
                  payable: 250_000,
                  isSuccessful: true,
                  status: 'Paid',
                  refId: 'REF-1',
                  createdAt: new Date('2026-01-02'),
               },
            ]}
         />
      )

      /* The status is not translated on purpose: a translation that disagrees
         with the provider's report is worse than an untranslated one. */
      expect(screen.getByText(/۲۵۰٬۰۰۰/)).toBeInTheDocument()
      expect(screen.getByText('Paid')).toBeInTheDocument()
      expect(screen.getByText(/REF-1/)).toBeInTheDocument()
   })

   it('says «no payments» when there are none', () => {
      render(<PaymentList rows={[]} />)

      expect(
         screen.getByText('پرداختی برای این مشتری ثبت نشده است.')
      ).toBeInTheDocument()
   })
})

describe('reviews', () => {
   it('shows the product, the rating and the text', () => {
      render(
         <ReviewList
            rows={[
               {
                  id: 'r1',
                  rating: 4,
                  text: 'کیفیت خوب بود.',
                  product: { title: 'شال ابریشمی' },
                  createdAt: new Date('2026-01-02'),
               },
            ]}
         />
      )

      expect(screen.getByText('شال ابریشمی')).toBeInTheDocument()
      expect(screen.getByText(/۴ از ۵/)).toBeInTheDocument()
      expect(screen.getByText('کیفیت خوب بود.')).toBeInTheDocument()
   })

   it('says «no reviews» rather than «no addresses»', () => {
      /* The exact failure three copy-pasted components produce. */
      render(<ReviewList rows={[]} />)

      expect(screen.getByText('این مشتری نظری ننوشته است.')).toBeInTheDocument()
   })

   it('survives a review whose product was archived', () => {
      /* `product` is nullable in the row type because the relation is an
         optional include; a missing title must degrade, not throw. */
      render(
         <ReviewList
            rows={[
               {
                  id: 'r1',
                  rating: 5,
                  text: 'عالی',
                  product: null,
                  createdAt: new Date('2026-01-02'),
               },
            ]}
         />
      )

      expect(screen.getByText('—')).toBeInTheDocument()
   })

   it('formats a review whose date arrives as a string', async () => {
      /* JSON does not carry `Date`; the API serialises `createdAt` to a string
         and the list has to accept both. Passing it straight to
         `Intl.DateTimeFormat` would throw `Invalid time value`. */
      const { ReviewList } = await import(
         '@/app/admin/(dashboard)/users/[userId]/components/relation-lists'
      )
      render(
         <ReviewList
            rows={[
               {
                  id: 'r1',
                  rating: 4,
                  text: 'خوب بود',
                  product: { title: 'کتاب' },
                  createdAt: '2024-05-01T09:00:00.000Z',
               },
            ]}
         />
      )

      expect(screen.getByText('کتاب')).toBeInTheDocument()
      /* The formatter ran: neither the raw ISO string nor `Invalid Date` is on
         screen. The digits are Persian-Indic, so the assertion is on what must
         be *absent* rather than on the exact rendering. */
      expect(screen.queryByText(/2024-05-01T/)).not.toBeInTheDocument()
      expect(screen.queryByText(/Invalid/)).not.toBeInTheDocument()
   })

   it('shows a dash when the product behind a review is gone', async () => {
      /* Reviews outlive products: a delisted item leaves `product: null`, and a
         blank title would read as a rendering bug. */
      const { ReviewList } = await import(
         '@/app/admin/(dashboard)/users/[userId]/components/relation-lists'
      )
      render(
         <ReviewList
            rows={[
               {
                  id: 'r1',
                  rating: 5,
                  text: 'عالی',
                  product: null,
                  createdAt: new Date('2024-05-01T09:00:00.000Z'),
               },
            ]}
         />
      )

      expect(screen.getByText('—')).toBeInTheDocument()
   })

   it('shows a dash for an address with no postal code', async () => {
      /* `postalCode` is optional; an empty run of text after the city reads as a
         layout bug, so the list says «unknown» explicitly. */
      const { AddressList } = await import(
         '@/app/admin/(dashboard)/users/[userId]/components/relation-lists'
      )
      render(
         <AddressList
            rows={[
               {
                  id: 'a1',
                  address: 'خیابان ولیعصر',
                  city: 'تهران',
                  postalCode: '',
                  phone: '09121234567',
                  createdAt: new Date('2024-01-01'),
               },
            ]}
         />
      )

      expect(screen.getByText(/—/)).toBeInTheDocument()
   })
})

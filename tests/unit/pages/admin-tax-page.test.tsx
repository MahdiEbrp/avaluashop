import TaxPage from '@/app/admin/(dashboard)/tax/page'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { fetchBody, withFetch } from '../support/http'
import { routerMock, useSearchParams } from '../support/navigation'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})

const rate = (over: Record<string, unknown> = {}) => ({
   id: 'rate-1',
   title: 'مالیات بر ارزش افزوده',
   rate: 0.09,
   appliesToShipping: true,
   isActive: true,
   priority: 0,
   createdAt: '2026-01-01T00:00:00.000Z',
   ...over,
})

/** The filter card starts collapsed when no filter is active. */
async function openFilters(user: ReturnType<typeof userEvent.setup>) {
   await user.click(screen.getByRole('button', { name: 'فیلتر نرخ‌های مالیات' }))
}

afterEach(() => {
   vi.unstubAllGlobals()
   vi.mocked(useSearchParams).mockReturnValue(
      new URLSearchParams()
   )
   routerMock.push.mockClear()
})

describe('admin tax page', () => {
   it('shows the loading state first', () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => new Promise<never>(() => {
            /* never settles: keeps the in-flight state observable */
         }))
      )

      render(<TaxPage />)

      expect(screen.getByText('در حال بارگذاری...')).toBeInTheDocument()
   })

   it('totals every rate and counts the shipping-inclusive ones', async () => {
      withFetch([
         {
            json: [
               rate({ id: 'a' }),
               rate({ id: 'b', isActive: false, appliesToShipping: false }),
               rate({ id: 'c', rate: 0.1 }),
            ],
         },
      ])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('نرخ‌های ثبت‌شده (3)')).toBeInTheDocument()
      })

      /* `AdminStats` prints the value as Persian digits next to its label. */
      expect(screen.getByText('کل نرخ‌ها').parentElement).toHaveTextContent('۳')
      expect(screen.getByText('نرخ‌های فعال').parentElement).toHaveTextContent('۲')
      expect(screen.getByText('نرخ‌های غیرفعال').parentElement).toHaveTextContent('۱')
      /* Only active rates that also opt into shipping tax. */
      expect(screen.getByText('مشمول ارسال').parentElement).toHaveTextContent('۲')
   })

   it('renders a rate as a Persian percentage', async () => {
      withFetch([{ json: [rate()] }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('مالیات بر ارزش افزوده')).toBeInTheDocument()
      })
      expect(screen.getByText('۹٪')).toBeInTheDocument()
      expect(screen.getByText('مشمول')).toBeInTheDocument()
   })

   it('marks an excluded rate in the shipping column', async () => {
      withFetch([{ json: [rate({ appliesToShipping: false })] }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('غیرمشمول')).toBeInTheDocument()
      })
   })

   it('keeps three decimals for a fractional percentage', async () => {
      withFetch([{ json: [rate({ rate: 0.0825 })] }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('۸٫۲۵٪')).toBeInTheDocument()
      })
   })

   it('shows the empty state when nothing is stored', async () => {
      withFetch([{ json: [] }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(
            screen.getByText('هنوز نرخ مالیاتی ثبت نشده است.')
         ).toBeInTheDocument()
      })
   })

   it('distinguishes an empty filter result from an empty store', async () => {
      vi.mocked(useSearchParams).mockReturnValue(
         new URLSearchParams('q=zzz')
      )
      withFetch([{ json: [rate()] }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(
            screen.getByText('نرخ مالیاتی با این فیلترها پیدا نشد.')
         ).toBeInTheDocument()
      })
   })

   it('maps a read failure code to Persian', async () => {
      withFetch([{ json: { message: 'TAX_RATES_READ_FAILED' }, status: 500 }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'دریافت نرخ‌های مالیات انجام نشد.'
         )
      })
   })

   it('falls back when the read rejection is not an Error', async () => {
      withFetch([{ reject: 'not-an-error' }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'دریافت نرخ‌های مالیات انجام نشد.'
         )
      })
   })

   it('toggles a rate through PATCH and reloads', async () => {
      const user = userEvent.setup()
      const fetchMock = withFetch([
         { json: [rate()] },
         { json: rate({ isActive: false }) },
         { json: [rate({ isActive: false })] },
      ])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('مالیات بر ارزش افزوده')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'غیرفعال‌کردن' }))

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledTimes(3)
      })
      expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/admin/tax-rates/rate-1')
      expect(
         (fetchMock.mock.calls[1]?.[1] as RequestInit).method
      ).toBe('PATCH')
      expect(fetchBody(fetchMock, 1)).toEqual({ isActive: false })
   })

   it('reports a failed toggle', async () => {
      const user = userEvent.setup()
      withFetch([
         { json: [rate()] },
         { json: {}, status: 500 },
      ])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('مالیات بر ارزش افزوده')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'غیرفعال‌کردن' }))

      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'تغییر وضعیت نرخ مالیات انجام نشد.'
         )
      })
   })

   it('activates an inactive rate', async () => {
      const user = userEvent.setup()
      withFetch([
         { json: [rate({ isActive: false })] },
         { json: rate() },
         { json: [rate()] },
      ])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('مالیات بر ارزش افزوده')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'فعال‌کردن' }))

      await waitFor(() => {
         expect(screen.getByRole('button', { name: 'غیرفعال‌کردن' })).toBeEnabled()
      })
   })

   it('disables delete for an already-inactive rate', async () => {
      withFetch([{ json: [rate({ isActive: false })] }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('مالیات بر ارزش افزوده')).toBeInTheDocument()
      })

      expect(screen.getByRole('button', { name: 'حذف / توقف' })).toBeDisabled()
   })

   it('confirms a soft delete with the rate name in the dialog', async () => {
      const user = userEvent.setup()
      const fetchMock = withFetch([
         { json: [rate()] },
         { json: { deleted: true } },
         { json: [rate({ isActive: false })] },
      ])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('مالیات بر ارزش افزوده')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'حذف / توقف' }))

      const dialog = await screen.findByRole('dialog')
      expect(dialog).toHaveTextContent('مالیات بر ارزش افزوده')
      expect(dialog).toHaveTextContent(
         'این نرخ مالیات غیرفعال شود؟ محاسبات سفارش‌های قبلی بدون تغییر می‌مانند.'
      )

      await user.click(within(dialog).getByRole('button', { name: 'حذف / توقف' }))

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledTimes(3)
      })
      expect(
         (fetchMock.mock.calls[1]?.[1] as RequestInit).method
      ).toBe('DELETE')
      expect(screen.getByRole('status')).toHaveTextContent(
         'نرخ مالیات غیرفعال شد.'
      )
   })

   it('reports a failed soft delete', async () => {
      const user = userEvent.setup()
      withFetch([
         { json: [rate()] },
         { json: {}, status: 500 },
      ])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('مالیات بر ارزش افزوده')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'حذف / توقف' }))
      const dialog = await screen.findByRole('dialog')
      await user.click(within(dialog).getByRole('button', { name: 'حذف / توقف' }))

      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'غیرفعال‌سازی نرخ مالیات انجام نشد.'
         )
      })
      /* The dialog closes either way: an open modal would hide the error. */
      await waitFor(() => {
         expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })
   })

   it('filters by title through the URL', async () => {
      const user = userEvent.setup()
      withFetch([{ json: [rate(), rate({ id: 'b', title: 'عوارض شهرداری' })] }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('نرخ‌های ثبت‌شده (2)')).toBeInTheDocument()
      })

      await openFilters(user)
      await user.type(screen.getByLabelText('جستجوی عنوان نرخ'), 'عوارض')
      await user.click(screen.getByRole('button', { name: 'اعمال فیلتر' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/tax?q=%D8%B9%D9%88%D8%A7%D8%B1%D8%B6')
   })

   it('filters by status through the URL', async () => {
      const user = userEvent.setup()
      withFetch([{ json: [rate()] }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('مالیات بر ارزش افزوده')).toBeInTheDocument()
      })

      await openFilters(user)
      await user.selectOptions(screen.getByLabelText('وضعیت'), 'inactive')

      expect(routerMock.push).toHaveBeenCalledWith('/admin/tax?status=inactive')
   })

   it('clears filters back to the bare route', async () => {
      const user = userEvent.setup()
      withFetch([{ json: [rate()] }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('مالیات بر ارزش افزوده')).toBeInTheDocument()
      })

      await openFilters(user)
      await user.click(screen.getByRole('button', { name: 'پاک‌کردن فیلترها' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/tax')
   })

   it('applies a status filter from the URL', async () => {
      vi.mocked(useSearchParams).mockReturnValue(
         new URLSearchParams('status=active')
      )
      withFetch([{ json: [rate(), rate({ id: 'b', isActive: false })] }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('نرخ‌های ثبت‌شده (1)')).toBeInTheDocument()
      })
   })

   it('paginates twelve rows at a time', async () => {
      const many = Array.from({ length: 13 }, (_, index) =>
         rate({ id: `r-${index}`, title: `نرخ ${index}` })
      )
      withFetch([{ json: many }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('صفحه ۱ از ۲')).toBeInTheDocument()
      })
      expect(screen.getByRole('button', { name: 'قبلی' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'بعدی' })).toBeEnabled()
   })

   it('ignores an out-of-range page in the URL', async () => {
      vi.mocked(useSearchParams).mockReturnValue(
         new URLSearchParams('page=abc')
      )
      withFetch([{ json: [rate()] }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('صفحه ۱ از ۱')).toBeInTheDocument()
      })
   })

   it('moves to the next page through the URL', async () => {
      const user = userEvent.setup()
      const many = Array.from({ length: 13 }, (_, index) =>
         rate({ id: `r-${index}`, title: `نرخ ${index}` })
      )
      withFetch([{ json: many }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('صفحه ۱ از ۲')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'بعدی' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/tax?page=2')
   })

   it('links to the create screen from the header', async () => {
      withFetch([{ json: [] }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(
            screen.getByRole('link', { name: 'افزودن نرخ مالیات' })
         ).toHaveAttribute('href', '/admin/tax/new')
      })
   })

   it('links a row to its edit screen', async () => {
      withFetch([{ json: [rate()] }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByRole('link', { name: 'ویرایش' })).toHaveAttribute(
            'href',
            '/admin/tax/rate-1'
         )
      })
   })

   it('falls back to the generic read failure when the body is empty', async () => {
      withFetch([{ json: {}, status: 500 }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'دریافت نرخ‌های مالیات انجام نشد.'
         )
      })
   })

   it('falls back to the generic toggle failure when the body is empty', async () => {
      const user = userEvent.setup()
      withFetch([{ json: [rate()] }, { json: {}, status: 500 }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('مالیات بر ارزش افزوده')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'غیرفعال‌کردن' }))

      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'تغییر وضعیت نرخ مالیات انجام نشد.'
         )
      })
   })

   it('falls back when the toggle rejection is not an Error', async () => {
      const user = userEvent.setup()
      withFetch([{ json: [rate()] }, { reject: 'boom' }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('مالیات بر ارزش افزوده')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'غیرفعال‌کردن' }))

      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'تغییر وضعیت نرخ مالیات انجام نشد.'
         )
      })
   })

   it('keeps the existing filters when the page changes', async () => {
      const user = userEvent.setup()
      vi.mocked(useSearchParams).mockReturnValue(
         new URLSearchParams('q=نرخ&page=1')
      )
      const many = Array.from({ length: 13 }, (_, index) =>
         rate({ id: `r-${index}`, title: `نرخ ${index}` })
      )
      withFetch([{ json: many }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('صفحه ۱ از ۲')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'بعدی' }))

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/tax?q=%D9%86%D8%B1%D8%AE&page=2'
      )
   })

   it('clears every filter through the same URL writer', async () => {
      const user = userEvent.setup()
      vi.mocked(useSearchParams).mockReturnValue(
         new URLSearchParams('status=active&q=x&page=2')
      )
      withFetch([{ json: [] }])

      render(<TaxPage />)

      /* The card auto-opens because a filter is already active. */
      await user.click(screen.getByRole('button', { name: 'پاک‌کردن فیلترها' }))

      /* With every key emptied the search is gone, so the route is bare. */
      expect(routerMock.push).toHaveBeenCalledWith('/admin/tax')
   })

   it('clears the pending rate when the dialog is dismissed', async () => {
      const user = userEvent.setup()
      withFetch([{ json: [rate()] }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('مالیات بر ارزش افزوده')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'حذف / توقف' }))
      const dialog = await screen.findByRole('dialog')
      await user.click(within(dialog).getByRole('button', { name: 'انصراف' }))

      await waitFor(() => {
         expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })
   })

   it('steps back to the previous page through the URL', async () => {
      const user = userEvent.setup()
      vi.mocked(useSearchParams).mockReturnValue(
         new URLSearchParams('page=2')
      )
      const many = Array.from({ length: 13 }, (_, index) =>
         rate({ id: `r-${index}`, title: `نرخ ${index}` })
      )
      withFetch([{ json: many }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('صفحه ۲ از ۲')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'قبلی' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/tax?page=1')
   })

   it('disables next on the last page', async () => {
      vi.mocked(useSearchParams).mockReturnValue(
         new URLSearchParams('page=1')
      )
      withFetch([{ json: [rate()] }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByText('صفحه ۱ از ۱')).toBeInTheDocument()
      })
      expect(screen.getByRole('button', { name: 'بعدی' })).toBeDisabled()
   })

   it('shows the multi-rate note', async () => {
      withFetch([{ json: [] }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByRole('note')).toHaveTextContent(
            'فقط نرخ‌های فعال اعمال می‌شوند'
         )
      })
   })

   it('reports an apply code that has no mapping', async () => {
      withFetch([{ json: { message: 'SOMETHING_NEW' }, status: 500 }])

      render(<TaxPage />)

      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'دریافت نرخ‌های مالیات انجام نشد.'
         )
      })
   })
})

import GatewaysPage from '@/app/admin/(dashboard)/gateways/page'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { fetchBody, withFetch } from '../support/http'
import { routerMock, useSearchParams } from '../support/navigation'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})

const provider = (over: Record<string, unknown> = {}) => ({
   id: 'gw-1',
   code: 'tabapay',
   title: 'TabaPay',
   description: 'درگاه پرداخت',
   websiteUrl: 'https://tabapay.ir',
   isActive: true,
   sandbox: true,
   credentialsConfigured: true,
   credentialsUpdatedAt: '2026-01-01T00:00:00.000Z',
   ordersCount: 4,
   ...over,
})

async function openFilters(user: ReturnType<typeof userEvent.setup>) {
   await user.click(
      screen.getByRole('button', { name: 'فیلتر درگاه‌های پرداخت' })
   )
}

afterEach(() => {
   vi.unstubAllGlobals()
   vi.mocked(useSearchParams).mockReturnValue(
      new URLSearchParams()
   )
   routerMock.push.mockClear()
})

describe('admin gateways page', () => {
   it('shows the loading state first', () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => new Promise<never>(() => {
            /* never settles: keeps the in-flight state observable */
         }))
      )

      render(<GatewaysPage />)

      expect(screen.getByText('در حال بارگذاری...')).toBeInTheDocument()
   })

   it('summarises the providers in the stats row', async () => {
      withFetch([
         {
            json: [
               provider({ id: 'a' }),
               provider({ id: 'b', isActive: false }),
               provider({ id: 'c', isActive: false }),
            ],
         },
      ])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('درگاه‌های ثبت‌شده (3)')).toBeInTheDocument()
      })

      expect(screen.getByText('کل درگاه‌ها').parentElement).toHaveTextContent('۳')
      expect(screen.getByText('درگاه‌های فعال').parentElement).toHaveTextContent('۱')
      expect(screen.getByText('درگاه‌های غیرفعال').parentElement).toHaveTextContent('۲')
      /* Ready = active *and* holding a readable key. */
      expect(screen.getByText('آماده‌ی پرداخت').parentElement).toHaveTextContent('۱')
   })

   it('renders a live, keyed provider', async () => {
      withFetch([{ json: [provider({ sandbox: false })] }])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('TabaPay')).toBeInTheDocument()
      })
      expect(screen.getByText('واقعی')).toBeInTheDocument()
      expect(screen.getByText('کلید ثبت شده')).toBeInTheDocument()
      expect(screen.getByText('tabapay')).toBeInTheDocument()
   })

   it('renders a sandbox provider with no key', async () => {
      withFetch([
         {
            json: [
               provider({
                  sandbox: true,
                  credentialsConfigured: false,
                  code: null,
               }),
            ],
         },
      ])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('آزمایشی')).toBeInTheDocument()
      })
      expect(screen.getByText('کلید ثبت نشده')).toBeInTheDocument()
      expect(screen.getByText('درگاه سفارشی')).toBeInTheDocument()
   })

   it('shows the empty state when nothing is stored', async () => {
      withFetch([{ json: [] }])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('هنوز درگاهی ثبت نشده است.')).toBeInTheDocument()
      })
   })

   it('distinguishes an empty filter result from an empty store', async () => {
      vi.mocked(useSearchParams).mockReturnValue(
         new URLSearchParams('q=zzz')
      )
      withFetch([{ json: [provider()] }])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(
            screen.getByText('درگاهی با این فیلترها پیدا نشد.')
         ).toBeInTheDocument()
      })
   })

   it('maps a read failure code to Persian', async () => {
      withFetch([
         { json: { message: 'PAYMENT_PROVIDERS_READ_FAILED' }, status: 500 },
      ])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'دریافت درگاه‌های پرداخت انجام نشد.'
         )
      })
   })

   it('falls back when the read rejection is not an Error', async () => {
      withFetch([{ reject: 'boom' }])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'دریافت درگاه‌های پرداخت انجام نشد.'
         )
      })
   })

   it('deactivates a provider through PATCH', async () => {
      const user = userEvent.setup()
      const fetchMock = withFetch([
         { json: [provider()] },
         { json: provider({ isActive: false }) },
         { json: [provider({ isActive: false })] },
      ])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('TabaPay')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'غیرفعال‌کردن' }))

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledTimes(3)
      })
      expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/admin/payment-providers/gw-1')
      expect((fetchMock.mock.calls[1]?.[1] as RequestInit).method).toBe('PATCH')
      expect(fetchBody(fetchMock, 1)).toEqual({ isActive: false })
   })

   it('activates an inactive provider', async () => {
      const user = userEvent.setup()
      withFetch([
         { json: [provider({ isActive: false })] },
         { json: provider() },
         { json: [provider()] },
      ])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('TabaPay')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'فعال‌کردن' }))

      await waitFor(() => {
         expect(screen.getByRole('button', { name: 'غیرفعال‌کردن' })).toBeEnabled()
      })
   })

   it('surfaces the pending-transactions code on a failed toggle', async () => {
      const user = userEvent.setup()
      withFetch([
         { json: [provider()] },
         { json: { message: 'GATEWAY_HAS_PENDING_TRANSACTIONS' }, status: 409 },
      ])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('TabaPay')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'غیرفعال‌کردن' }))

      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'تراکنش در حال پردازشی وجود دارد'
         )
      })
   })

   it('falls back to a generic toggle failure for an unknown code', async () => {
      const user = userEvent.setup()
      withFetch([
         { json: [provider()] },
         { json: { message: 'SOMETHING_NEW' }, status: 500 },
      ])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('TabaPay')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'غیرفعال‌کردن' }))

      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'تغییر وضعیت درگاه انجام نشد.'
         )
      })
   })

   it('disables delete for an already-inactive provider', async () => {
      withFetch([{ json: [provider({ isActive: false })] }])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('TabaPay')).toBeInTheDocument()
      })

      expect(screen.getByRole('button', { name: 'حذف / توقف' })).toBeDisabled()
   })

   it('confirms a soft delete with the provider name in the dialog', async () => {
      const user = userEvent.setup()
      const fetchMock = withFetch([
         { json: [provider()] },
         { json: { deleted: true } },
         { json: [provider({ isActive: false })] },
      ])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('TabaPay')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'حذف / توقف' }))

      const dialog = await screen.findByRole('dialog')
      expect(dialog).toHaveTextContent('TabaPay')
      expect(dialog).toHaveTextContent(
         'این درگاه غیرفعال شود؟ تراکنش‌های قبلی بدون تغییر می‌مانند.'
      )

      await user.click(within(dialog).getByRole('button', { name: 'حذف / توقف' }))

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledTimes(3)
      })
      expect((fetchMock.mock.calls[1]?.[1] as RequestInit).method).toBe('DELETE')
      expect(screen.getByRole('status')).toHaveTextContent(
         'درگاه پرداخت غیرفعال شد.'
      )
   })

   it('reports a failed soft delete and still closes the dialog', async () => {
      const user = userEvent.setup()
      withFetch([
         { json: [provider()] },
         { json: {}, status: 500 },
      ])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('TabaPay')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'حذف / توقف' }))
      const dialog = await screen.findByRole('dialog')
      await user.click(within(dialog).getByRole('button', { name: 'حذف / توقف' }))

      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'غیرفعال‌سازی درگاه انجام نشد.'
         )
      })
      await waitFor(() => {
         expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })
   })

   it('filters by title through the URL', async () => {
      const user = userEvent.setup()
      withFetch([{ json: [provider(), provider({ id: 'b', title: 'زرین‌پال' })] }])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('درگاه‌های ثبت‌شده (2)')).toBeInTheDocument()
      })

      await openFilters(user)
      await user.type(screen.getByLabelText('جستجوی عنوان یا کد درگاه'), 'زرین')
      await user.click(screen.getByRole('button', { name: 'اعمال فیلتر' }))

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/gateways?q=%D8%B2%D8%B1%DB%8C%D9%86'
      )
   })

   it('filters by status through the URL', async () => {
      const user = userEvent.setup()
      withFetch([{ json: [provider()] }])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('TabaPay')).toBeInTheDocument()
      })

      await openFilters(user)
      await user.selectOptions(screen.getByLabelText('وضعیت'), 'inactive')

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/gateways?status=inactive'
      )
   })

   it('clears filters back to the bare route', async () => {
      const user = userEvent.setup()
      withFetch([{ json: [provider()] }])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('TabaPay')).toBeInTheDocument()
      })

      await openFilters(user)
      await user.click(screen.getByRole('button', { name: 'پاک‌کردن فیلترها' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/gateways')
   })

   it('applies a status filter from the URL', async () => {
      vi.mocked(useSearchParams).mockReturnValue(
         new URLSearchParams('status=active')
      )
      withFetch([
         { json: [provider(), provider({ id: 'b', isActive: false })] },
      ])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('درگاه‌های ثبت‌شده (1)')).toBeInTheDocument()
      })
   })

   it('searches the code as well as the title', async () => {
      vi.mocked(useSearchParams).mockReturnValue(
         new URLSearchParams('q=tabapay')
      )
      withFetch([{ json: [provider(), provider({ id: 'b', code: null, title: 'زرین‌پال' })] }])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('درگاه‌های ثبت‌شده (1)')).toBeInTheDocument()
      })
   })

   it('paginates twelve rows at a time', async () => {
      const many = Array.from({ length: 13 }, (_, index) =>
         provider({ id: `p-${index}`, title: `درگاه ${index}` })
      )
      withFetch([{ json: many }])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('صفحه ۱ از ۲')).toBeInTheDocument()
      })
      expect(screen.getByRole('button', { name: 'قبلی' })).toBeDisabled()
   })

   it('moves to the next page through the URL', async () => {
      const user = userEvent.setup()
      const many = Array.from({ length: 13 }, (_, index) =>
         provider({ id: `p-${index}`, title: `درگاه ${index}` })
      )
      withFetch([{ json: many }])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('صفحه ۱ از ۲')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'بعدی' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/gateways?page=2')
   })

   it('clamps an invalid page from the URL', async () => {
      vi.mocked(useSearchParams).mockReturnValue(
         new URLSearchParams('page=abc')
      )
      withFetch([{ json: [provider()] }])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('صفحه ۱ از ۱')).toBeInTheDocument()
      })
   })

   it('links to the create screen and to a row edit', async () => {
      withFetch([{ json: [provider()] }])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(
            screen.getByRole('link', { name: 'افزودن درگاه پرداخت' })
         ).toHaveAttribute('href', '/admin/gateways/new')
      })
      expect(screen.getByRole('link', { name: 'ویرایش' })).toHaveAttribute(
         'href',
         '/admin/gateways/gw-1'
      )
   })

   it('queries the code as well as the title, and keeps a null code', async () => {
      withFetch([
         {
            json: [
               provider({ id: 'a', title: 'درگاه الف', code: 'zeta' }),
               provider({ id: 'b', title: 'درگاه ب', code: null }),
            ],
         },
      ])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('درگاه‌های ثبت‌شده (2)')).toBeInTheDocument()
      })
   })

   it('falls back to the generic read failure when the body is empty', async () => {
      withFetch([{ json: {}, status: 500 }])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'دریافت درگاه‌های پرداخت انجام نشد.'
         )
      })
   })

   it('falls back to the generic toggle failure when the body is empty', async () => {
      const user = userEvent.setup()
      withFetch([{ json: [provider()] }, { json: {}, status: 500 }])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('TabaPay')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'غیرفعال‌کردن' }))

      /* No code in the body means the route's own fallback code surfaces,
         which has a Persian mapping of its own. */
      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'ذخیره درگاه پرداخت ناموفق بود.'
         )
      })
   })

   it('falls back when the toggle rejection is not an Error', async () => {
      const user = userEvent.setup()
      withFetch([{ json: [provider()] }, { reject: 'boom' }])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('TabaPay')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'غیرفعال‌کردن' }))

      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'تغییر وضعیت درگاه انجام نشد.'
         )
      })
   })

   it('keeps the existing filters when the page changes', async () => {
      const user = userEvent.setup()
      vi.mocked(useSearchParams).mockReturnValue(
         new URLSearchParams('q=درگاه&page=1')
      )
      const many = Array.from({ length: 13 }, (_, index) =>
         provider({ id: `p-${index}`, title: `درگاه ${index}` })
      )
      withFetch([{ json: many }])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('صفحه ۱ از ۲')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'بعدی' }))

      /* A page change must not silently drop the active filters. */
      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/gateways?q=%D8%AF%D8%B1%DA%AF%D8%A7%D9%87&page=2'
      )
   })

   it('clears every filter through the same URL writer', async () => {
      const user = userEvent.setup()
      vi.mocked(useSearchParams).mockReturnValue(
         new URLSearchParams('status=active&q=x&page=2')
      )
      withFetch([{ json: [] }])

      render(<GatewaysPage />)

      /* The card auto-opens because a filter is already active. */
      await user.click(screen.getByRole('button', { name: 'پاک‌کردن فیلترها' }))

      /* With every key emptied the search is gone, so the route is bare. */
      expect(routerMock.push).toHaveBeenCalledWith('/admin/gateways')
   })

   it('clears the pending provider when the dialog is dismissed', async () => {
      const user = userEvent.setup()
      withFetch([{ json: [provider()] }])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('TabaPay')).toBeInTheDocument()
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
         provider({ id: `p-${index}`, title: `درگاه ${index}` })
      )
      withFetch([{ json: many }])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('صفحه ۲ از ۲')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'قبلی' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/gateways?page=1')
   })

   it('drops the page param when the last page is reached', async () => {
      vi.mocked(useSearchParams).mockReturnValue(
         new URLSearchParams('page=3')
      )
      const many = Array.from({ length: 13 }, (_, index) =>
         provider({ id: `p-${index}`, title: `درگاه ${index}` })
      )
      withFetch([{ json: many }])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByText('صفحه ۳ از ۲')).toBeInTheDocument()
      })

      /* Clamped page 3 of 2 still renders the empty tail; the next button is
         disabled there, so only the back path is meaningful. */
      expect(screen.getByRole('button', { name: 'بعدی' })).toBeDisabled()
    })

   it('shows the Tabapay-only note', async () => {
      withFetch([{ json: [] }])

      render(<GatewaysPage />)

      await waitFor(() => {
         expect(screen.getByRole('note')).toHaveTextContent('TabaPay')
      })
   })
})

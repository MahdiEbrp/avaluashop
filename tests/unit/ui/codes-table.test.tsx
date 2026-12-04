import {
   CodesTable,
   type CodeColumn,
} from '@/app/admin/(dashboard)/codes/components/table'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { routerMock } from '../support/navigation'

vi.mock('next/navigation', async () => {
   const navigation = await import('../support/navigation')

   return {
      ...navigation,
      useRouter: () => routerMock,
   }
})

vi.mock('react-hot-toast', () => ({
   toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

import { toast } from 'react-hot-toast'

const user = () => userEvent.setup({ pointerEventsCheck: 0 })

const makeRow = (overrides: Partial<CodeColumn> = {}): CodeColumn => ({
   id: 'c1',
   code: 'WINTER20',
   description: 'تخفیف زمستان',
   percent: 20,
   stock: 15,
   minOrderAmount: 150_000,
   maxUsesPerUser: 2,
   validity: '۱۴۰۴/۱۰/۱۱ تا ۱۴۰۴/۱۰/۲۱',
   orders: 0,
   status: 'active',
   ...overrides,
})

const fetchMock = (impl: () => Promise<Response>) => {
   const mock = vi.fn().mockImplementation(impl)

   vi.stubGlobal('fetch', mock)

   return mock
}

beforeEach(() => {
   routerMock.refresh.mockClear()
   vi.mocked(toast.success).mockClear()
   vi.mocked(toast.error).mockClear()
})

afterEach(() => {
   vi.unstubAllGlobals()
})

describe('CodesTable', () => {
   it('renders the desktop rows and the mobile cards', () => {
      render(<CodesTable data={[makeRow()]} />)

      const table = within(screen.getByRole('table'))
      const list = within(screen.getByRole('list'))

      expect(table.getByText('WINTER20')).toBeInTheDocument()
      expect(table.getByText('تخفیف زمستان')).toBeInTheDocument()
      expect(list.getByText('WINTER20')).toBeInTheDocument()
      expect(list.getAllByText('فعال').length).toBeGreaterThan(0)
      expect(
         table.getByRole('spinbutton', { name: 'درصد WINTER20' })
      ).toHaveValue(20)
   })

   it('renders the remaining status pills', () => {
      render(
         <CodesTable
            data={[
               makeRow({ id: 'a', code: 'UPCOMING1', status: 'upcoming' }),
               makeRow({ id: 'b', code: 'EXPIRED1', status: 'expired' }),
               makeRow({ id: 'c', code: 'EXHAUST1', status: 'exhausted' }),
            ]}
         />
      )

      expect(screen.getAllByText('در انتظار شروع').length).toBeGreaterThan(0)
      expect(screen.getAllByText('منقضی‌شده').length).toBeGreaterThan(0)
      expect(screen.getAllByText('تمام‌شده').length).toBeGreaterThan(0)
   })

   it('saves the inline edit and refreshes the server data', async () => {
      fetchMock(() => Promise.resolve(new Response('{}', { status: 200 })))
      render(<CodesTable data={[makeRow()]} />)

      const percent = screen.getAllByRole('spinbutton', {
         name: 'درصد WINTER20',
      })[0]

      await user().clear(percent)
      await user().type(percent, '25')
      await user().click(
         screen.getAllByRole('button', { name: 'ذخیره' })[0]
      )

      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith('تغییرات ذخیره شد.')
      })

      expect(routerMock.refresh).toHaveBeenCalled()

      const init = fetchMockCalls()[0][1]

      if (!init?.body) throw new Error('expected a request init with a body')

      const body = JSON.parse(init.body as string) as Record<string, unknown>

      expect(body).toMatchObject({ percent: 25, stock: 15 })
   })

   it('saves the stock edit from the mobile card', async () => {
      fetchMock(() => Promise.resolve(new Response('{}', { status: 200 })))
      render(<CodesTable data={[makeRow()]} />)

      const stock = screen.getAllByRole('spinbutton', {
         name: 'موجودی WINTER20',
      })[1]

      await user().clear(stock)
      await user().type(stock, '7')
      await user().click(
         screen.getAllByRole('button', { name: 'ذخیره' })[1]
      )

      await waitFor(() => {
         expect(fetchMockCalls()[0][0]).toBe('/api/admin/codes/c1')
      })

      const init = fetchMockCalls()[0][1]

      if (!init?.body) throw new Error('expected a request init with a body')

      const body = JSON.parse(init.body as string) as Record<string, unknown>

      expect(body).toMatchObject({ stock: 7 })
   })

   it('patches only the targeted row when several codes are listed', async () => {
      const second = makeRow({
         id: 'c2',
         code: 'SPRING10',
         percent: 10,
         stock: 30,
      })

      fetchMock(() => Promise.resolve(new Response('{}', { status: 200 })))
      render(<CodesTable data={[makeRow(), second]} />)

      const percent = screen.getAllByRole('spinbutton', {
         name: 'درصد WINTER20',
      })[0]

      await user().clear(percent)
      await user().type(percent, '35')

      expect(
         screen.getAllByRole('spinbutton', { name: 'درصد SPRING10' })[0]
      ).toHaveValue(10)
   })

   it('reports a delete failure when the error body is not JSON', async () => {
      fetchMock(() =>
         Promise.resolve(
            new Response('not-json', {
               status: 500,
               headers: { 'Content-Type': 'text/plain' },
            })
         )
      )

      render(<CodesTable data={[makeRow()]} />)

      await user().click(
         screen.getAllByRole('button', { name: 'حذف' })[0]
      )
      await user().click(
         await screen.findByRole('button', { name: 'تأیید و ادامه' })
      )

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith('حذف کد تخفیف انجام نشد.')
      })
   })

   it('reports a save failure without refreshing', async () => {
      fetchMock(() => Promise.resolve(new Response('{}', { status: 500 })))
      render(<CodesTable data={[makeRow()]} />)

      await user().click(
         screen.getAllByRole('button', { name: 'ذخیره' })[0]
      )

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'ذخیره تغییرات انجام نشد.'
         )
      })
      expect(routerMock.refresh).not.toHaveBeenCalled()
   })

   it('reports a network save failure', async () => {
      fetchMock(() => Promise.reject(new Error('offline')))
      render(<CodesTable data={[makeRow()]} />)

      await user().click(
         screen.getAllByRole('button', { name: 'ذخیره' })[0]
      )

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith('خطا در ذخیره')
      })
   })

   it('confirms and deletes a code, then refreshes', async () => {
      const mock = fetchMock(() =>
         Promise.resolve(Response.json({ deleted: true }, { status: 200 }))
      )

      render(<CodesTable data={[makeRow()]} />)

      await user().click(
         screen.getAllByRole('button', { name: 'حذف' })[0]
      )
      await user().click(
         await screen.findByRole('button', { name: 'تأیید و ادامه' })
      )

      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith('کد تخفیف حذف شد.')
      })
      expect(mock).toHaveBeenCalledWith('/api/admin/codes/c1', {
         method: 'DELETE',
      })
      expect(routerMock.refresh).toHaveBeenCalled()
   })

   it('maps DISCOUNT_CODE_IN_USE to the dedicated message', async () => {
      fetchMock(() =>
         Promise.resolve(
            Response.json(
               { message: 'DISCOUNT_CODE_IN_USE' },
               { status: 409 }
            )
         )
      )

      render(<CodesTable data={[makeRow()]} />)

      await user().click(
         screen.getAllByRole('button', { name: 'حذف' })[0]
      )
      await user().click(
         await screen.findByRole('button', { name: 'تأیید و ادامه' })
      )

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'این کد در سفارش ثبت شده و برای حفظ سوابق قابل حذف نیست.'
         )
      })
   })

   it('reports generic and network delete failures', async () => {
      const mock = fetchMock(() =>
         Promise.resolve(new Response('{}', { status: 500 }))
      )

      render(<CodesTable data={[makeRow()]} />)

      await user().click(
         screen.getAllByRole('button', { name: 'حذف' })[0]
      )
      await user().click(
         await screen.findByRole('button', { name: 'تأیید و ادامه' })
      )

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith('حذف کد تخفیف انجام نشد.')
      })
      expect(mock).toHaveBeenCalledTimes(1)
   })

   it('reports a network delete failure', async () => {
      fetchMock(() => Promise.reject(new Error('offline')))

      render(<CodesTable data={[makeRow()]} />)

      await user().click(
         screen.getAllByRole('button', { name: 'حذف' })[0]
      )
      await user().click(
         await screen.findByRole('button', { name: 'تأیید و ادامه' })
      )

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith('خطا در حذف')
      })
   })

   it('disables the delete button for codes used in orders', () => {
      render(<CodesTable data={[makeRow({ orders: 3 })]} />)

      const deleteButtons = screen.getAllByRole('button', { name: 'حذف' })

      for (const button of deleteButtons) {
         expect(button).toBeDisabled()
      }
   })

   it('closes the confirm dialog without deleting on cancel', async () => {
      const mock = fetchMock(() =>
         Promise.resolve(Response.json({ deleted: true }))
      )

      render(<CodesTable data={[makeRow()]} />)

      await user().click(
         screen.getAllByRole('button', { name: 'حذف' })[0]
      )
      await user().click(
         await screen.findByRole('button', { name: 'انصراف' })
      )

      expect(mock).not.toHaveBeenCalled()
   })

   it('shows the fresh empty state and the filtered reset link', () => {
      const { unmount } = render(<CodesTable data={[]} />)

      expect(screen.getByText('هنوز کد تخفیفی ثبت نشده')).toBeInTheDocument()
      unmount()

      render(<CodesTable data={[]} hasActiveFilters />)

      expect(screen.getByText('کدی پیدا نشد')).toBeInTheDocument()
      expect(
         screen.getByRole('link', { name: /پاک‌کردن فیلترها/ })
      ).toHaveAttribute('href', '/admin/codes')
   })

   it('re-syncs local inputs when the server sends fresh data', async () => {
      const { rerender } = render(<CodesTable data={[makeRow()]} />)

      rerender(<CodesTable data={[makeRow({ percent: 55 })]} />)

      await waitFor(() => {
         expect(
            screen.getAllByRole('spinbutton', { name: 'درصد WINTER20' })[0]
         ).toHaveValue(55)
      })
   })
})

function fetchMockCalls(): [string, RequestInit?][] {
   const mock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>

   return mock.mock.calls as unknown as [string, RequestInit?][]
}

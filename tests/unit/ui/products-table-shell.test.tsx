import { ProductsTableShell } from '@/app/admin/(dashboard)/products/components/table-shell'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import toast from 'react-hot-toast'

vi.mock('react-hot-toast', () => ({
   default: Object.assign(vi.fn(), {
      success: vi.fn(),
      error: vi.fn(),
   }),
}))

const product = {
   id: 'p1',
   title: 'کفش اول',
   priceValue: 2_400_000,
   discountValue: 0,
   category: 'کفش',
   brand: 'برند',
   sales: 3,
   stock: 12,
   isAvailable: true,
   image: null,
}

const second = { ...product, id: 'p2', title: 'کفش دوم' }

const fetchMock = vi.fn()

/** The three response shapes the endpoint can answer with. */
const reply = (body: unknown, ok = true) =>
   Promise.resolve({
      ok,
      json: () => Promise.resolve(body),
   } as Response)

async function selectFirstRow() {
   const [table] = screen.getAllByRole('table')
   await userEvent.click(
      within(table).getAllByRole('checkbox', { name: /انتخاب ردیف/ })[0]
   )
}

async function clickPublish() {
   await userEvent.click(
      screen.getByRole('button', { name: 'قابل فروش شود' })
   )
}

describe('products table shell', () => {
   beforeEach(() => {
      fetchMock.mockReset()
      vi.stubGlobal('fetch', fetchMock)
   })

   it('reports the number that actually changed', async () => {
      fetchMock.mockReturnValue(reply({ updated: 2, unchanged: 0, skipped: 0 }))

      render(<ProductsTableShell data={[product, second]} hasActiveFilters={false} sort={null} params={{}} />)
      await selectFirstRow()
      await clickPublish()

      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith('۲ محصول به‌روزرسانی شد.')
      })
   })

   it('says nothing changed rather than claiming a success', async () => {
      /* The selected rows were already available. A green «انجام شد» here is
         a lie the admin has no way to check. */
      fetchMock.mockReturnValue(reply({ updated: 0, unchanged: 1, skipped: 0 }))

      render(<ProductsTableShell data={[product]} hasActiveFilters={false} sort={null} params={{}} />)
      await selectFirstRow()
      await clickPublish()

      await waitFor(() => {
         expect(toast).toHaveBeenCalledWith(
            'وضعیت محصولات انتخاب‌شده از قبل همین بود.',
            { icon: 'ℹ️' }
         )
      })
   })

   it('reports rows that disappeared as a partial, not a failure', async () => {
      /* A stale tab: one id was deleted since the list rendered. The others
         still changed, so this is a warning with both numbers. */
      fetchMock.mockReturnValue(reply({ updated: 1, unchanged: 0, skipped: 1 }))

      render(<ProductsTableShell data={[product, second]} hasActiveFilters={false} sort={null} params={{}} />)
      await selectFirstRow()
      await clickPublish()

      await waitFor(() => {
         expect(toast).toHaveBeenCalledWith(
            '۱ محصول تغییر کرد و ۱ مورد پیدا نشد.',
            { icon: '⚠️' }
         )
      })
   })

   it('shows the server message when the request is refused', async () => {
      fetchMock.mockReturnValue(
         reply({ error: 'حداکثر ۲۰۰ محصول در هر عملیات' }, false)
      )

      render(<ProductsTableShell data={[product]} hasActiveFilters={false} sort={null} params={{}} />)
      await selectFirstRow()
      await clickPublish()

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'حداکثر ۲۰۰ محصول در هر عملیات'
         )
      })
   })

   it('falls back to the generic failure when the body is not JSON', async () => {
      fetchMock.mockReturnValue(
         Promise.resolve({
            ok: false,
            json: () => Promise.reject(new Error('not json')),
         } as unknown as Response)
      )

      render(<ProductsTableShell data={[product]} hasActiveFilters={false} sort={null} params={{}} />)
      await selectFirstRow()
      await clickPublish()

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'عملیات گروهی انجام نشد. دوباره تلاش کنید.'
         )
      })
   })

   it('treats a dropped connection as a failure', async () => {
      /* The rows may or may not have changed. Claiming success would be the
         unsafe direction to be wrong in. */
      fetchMock.mockRejectedValue(new Error('offline'))

      render(<ProductsTableShell data={[product]} hasActiveFilters={false} sort={null} params={{}} />)
      await selectFirstRow()
      await clickPublish()

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'عملیات گروهی انجام نشد. دوباره تلاش کنید.'
         )
      })
   })

   it('posts the selected ids and the action as JSON', async () => {
      fetchMock.mockReturnValue(reply({ updated: 1, unchanged: 0, skipped: 0 }))

      render(<ProductsTableShell data={[product, second]} hasActiveFilters={false} sort={null} params={{}} />)
      await selectFirstRow()
      await clickPublish()

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledWith(
            '/api/admin/products/bulk',
            expect.objectContaining({
               method: 'POST',
               body: JSON.stringify({ ids: ['p1'], action: 'publish' }),
            })
         )
      })
   })

   it('passes the sort through to the table so the arrow matches the data', () => {
      render(
         <ProductsTableShell
            data={[product]}
            hasActiveFilters={false}
            sort={{ key: 'priceValue', dir: 'desc' }}
            params={{ sort: 'priceValue', dir: 'desc' }}
         />
      )

      const [table] = screen.getAllByRole('table')
      expect(
         within(table).getByRole('columnheader', { name: /قیمت/ })
      ).toHaveAttribute('aria-sort', 'descending')
   })

   it('submits on the clear button without calling the endpoint', async () => {
      render(<ProductsTableShell data={[product, second]} hasActiveFilters={false} sort={null} params={{}} />)
      await selectFirstRow()

      /* The bar was up; clearing it must not fire a request — «لغو انتخاب» is
         a local decision. */
      expect(screen.getByRole('status')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'لغو انتخاب' }))

      expect(screen.queryByRole('status')).toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()
   })
})

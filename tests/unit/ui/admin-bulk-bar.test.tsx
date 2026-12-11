/**
 * The floating selection bar.
 *
 * Three behaviours matter, and one of them is about *not* doing something:
 *
 * - the counts the operator sees after a run distinguish «changed» from «was
 *   already like that», because the two mean different things;
 * - a ban asks first, because it takes access away from several accounts at
 *   once;
 * - the bar disappears when the selection is cleared, so a stale bar cannot
 *   fire an action against rows the operator has since refreshed away.
 */
import { BulkBar } from '@/app/admin/(dashboard)/users/components/bulk-bar'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { routerMock } from '../support/navigation'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   return { ...actual, ...(await import('../support/navigation')) }
})
vi.mock('react-hot-toast', () => ({
   toast: { success: vi.fn(), error: vi.fn() },
}))

beforeEach(() => {
   routerMock.refresh.mockClear()
   vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({ changed: 2, skipped: 1 })))
   )
   vi.stubGlobal('confirm', vi.fn(() => true))
})

describe('bulk bar', () => {
   it('renders nothing without a selection', () => {
      const { container } = render(<BulkBar selectedIds={[]} onClear={vi.fn()} />)

      expect(container).toBeEmptyDOMElement()
   })

   it('counts the selection in Persian digits', () => {
      render(<BulkBar selectedIds={['a', 'b', 'c']} onClear={vi.fn()} />)

      expect(screen.getByText('۳ کاربر انتخاب شده')).toBeInTheDocument()
   })

   it('posts the ids and the action', async () => {
      const user = userEvent.setup()
      render(<BulkBar selectedIds={['u1', 'u2']} onClear={vi.fn()} />)

      await user.click(screen.getByRole('button', { name: 'رفع مسدودی' }))

      await waitFor(() => {
         expect(routerMock.refresh).toHaveBeenCalled()
      })
      const [url, init] = vi.mocked(fetch).mock.calls[0] as unknown as [
         string,
         { body: string },
      ]
      expect(url).toBe('/api/admin/users/bulk')
      expect(JSON.parse(init.body)).toEqual({ ids: ['u1', 'u2'], action: 'unban' })
   })

   it('reports changed and skipped separately', async () => {
      const user = userEvent.setup()
      const { toast } = await import('react-hot-toast')
      render(<BulkBar selectedIds={['u1']} onClear={vi.fn()} />)

      await user.click(screen.getByRole('button', { name: 'تأیید دستی' }))

      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith(
            '۲ تغییر کرد؛ ۱ از قبل همین بود.'
         )
      })
   })

   it('asks before banning, and does nothing when the answer is no', async () => {
      vi.mocked(globalThis.confirm).mockReturnValue(false)
      const user = userEvent.setup()
      render(<BulkBar selectedIds={['u1']} onClear={vi.fn()} />)

      await user.click(screen.getByRole('button', { name: 'مسدودکردن' }))

      expect(globalThis.confirm).toHaveBeenCalled()
      expect(fetch).not.toHaveBeenCalled()
   })

   it('clears the selection after a successful run', async () => {
      const onClear = vi.fn()
      const user = userEvent.setup()
      render(<BulkBar selectedIds={['u1']} onClear={onClear} />)

      await user.click(screen.getByRole('button', { name: 'تأیید دستی' }))

      await waitFor(() => {
         expect(onClear).toHaveBeenCalled()
      })
   })

   it('keeps the selection when the request fails', async () => {
      /* The operator has to be able to retry without re-picking the rows. */
      vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('', { status: 500 }))))
      const onClear = vi.fn()
      const user = userEvent.setup()
      render(<BulkBar selectedIds={['u1']} onClear={onClear} />)

      await user.click(screen.getByRole('button', { name: 'تأیید دستی' }))

      await waitFor(() => {
         expect(fetch).toHaveBeenCalled()
      })
      expect(onClear).not.toHaveBeenCalled()
   })

   it('reports a network failure and keeps the selection', async () => {
      /* `fetch` rejecting is not a `!response.ok`: there is no response to
         inspect, and the `catch` is the only place the operator hears about it.
         Keeping the selection matters for the same reason as a 500. */
      vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))))
      const onClear = vi.fn()
      const user = userEvent.setup()
      render(<BulkBar selectedIds={['u1']} onClear={onClear} />)

      await user.click(screen.getByRole('button', { name: 'تأیید دستی' }))

      const { toast } = await import('react-hot-toast')
      await waitFor(() => {
         expect(toast.error).toHaveBeenCalled()
      })
      expect(onClear).not.toHaveBeenCalled()
   })
})

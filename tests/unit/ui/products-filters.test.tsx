import { ExportCsvButton } from '@/app/admin/(dashboard)/products/components/export-csv-button'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

/**
 * The CSV is built on the server now, so the button's whole job is: call the
 * route with the *filters* (never the page), label itself with the count, and
 * stay honest about being disabled when there is nothing to export.
 */
describe('ExportCsvButton', () => {
   const params = {
      q: 'کفش',
      category: 'c1',
      page: '3',
      per: '25',
   }

   it('labels itself with the filtered count', () => {
      render(<ExportCsvButton count={124} params={params} />)

      expect(
         screen.getByRole('button', { name: 'خروجی (۱۲۴ مورد)' })
      ).toBeInTheDocument()
   })

   it('is disabled when the filter matches nothing', () => {
      render(<ExportCsvButton count={0} params={{}} />)

      expect(screen.getByRole('button')).toBeDisabled()
   })

   it('asks for the whole list, not the page in view', async () => {
      const user = userEvent.setup()
      const fetchMock = vi.fn(() =>
         Promise.resolve(
            new Response('id\r\n', {
               status: 200,
               headers: { 'Content-Type': 'text/csv; charset=utf-8' },
            })
         )
      )
      vi.stubGlobal('fetch', fetchMock)
      /* Spy on the static methods: replacing `URL` wholesale also removes the
         constructor the component uses to parse its own request URL. */
      const createObjectURL = vi
         .spyOn(URL, 'createObjectURL')
         .mockReturnValue('blob:csv')
      const revokeObjectURL = vi
         .spyOn(URL, 'revokeObjectURL')
         .mockImplementation(() => {
            /* jsdom has no object URL registry. */
         })
      const click = vi
         .spyOn(HTMLAnchorElement.prototype, 'click')
         .mockImplementation(() => {
            /* jsdom would try to navigate. */
         })

      render(<ExportCsvButton count={2} params={params} />)
      await user.click(screen.getByRole('button'))

      const [url] = fetchMock.mock.calls[0] as unknown as [string]
      const query = new URL(url, 'http://localhost').searchParams

      expect(query.get('q')).toBe('کفش')
      expect(query.get('category')).toBe('c1')

      /* Paging is deliberately dropped: the file is the list. */
      expect(query.has('page')).toBe(false)
      expect(query.has('per')).toBe(false)

      await waitFor(() => {
         expect(createObjectURL).toHaveBeenCalled()
      })
      expect(click).toHaveBeenCalled()
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:csv')

      click.mockRestore()
      createObjectURL.mockRestore()
      revokeObjectURL.mockRestore()
      vi.unstubAllGlobals()
   })

   it('does not hand the user a broken file when the server fails', async () => {
      const user = userEvent.setup()
      const fetchMock = vi.fn(() =>
         Promise.resolve(new Response('{"message":"nope"}', { status: 500 }))
      )
      vi.stubGlobal('fetch', fetchMock)
      const createObjectURL = vi
         .spyOn(URL, 'createObjectURL')
         .mockReturnValue('blob:csv')

      render(<ExportCsvButton count={2} params={{}} />)
      await user.click(screen.getByRole('button'))

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalled()
      })
      expect(createObjectURL).not.toHaveBeenCalled()

      /* The button is usable again so the operator can retry. */
      expect(screen.getByRole('button')).not.toBeDisabled()
      createObjectURL.mockRestore()
      vi.unstubAllGlobals()
   })

   it('survives a network drop', async () => {
      const user = userEvent.setup()
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.reject(new Error('offline')))
      )

      render(<ExportCsvButton count={2} params={{}} />)
      await user.click(screen.getByRole('button'))

      await waitFor(() => {
         expect(globalThis.fetch).toHaveBeenCalled()
      })
      expect(screen.getByRole('button')).not.toBeDisabled()
      vi.unstubAllGlobals()
   })
})

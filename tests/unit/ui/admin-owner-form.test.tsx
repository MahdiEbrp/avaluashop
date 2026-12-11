/**
 * The administrator's profile form.
 *
 * It is the one place an administrator's own reach can be broken: the email is
 * what the reset link goes to, and `required` on the input is the only thing
 * stopping an empty one from being saved. The tests pin the two writes it makes
 * — the PATCH and the reset mail — and that a failure says so rather than
 * pretending the change landed.
 */
import { OwnerForm } from '@/app/admin/(dashboard)/users/owners/[ownerId]/owner-form'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { routerMock } from '../support/navigation'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})
vi.mock('react-hot-toast', () => ({
   toast: { success: vi.fn(), error: vi.fn() },
}))

const owner = {
   id: 'o1',
   name: 'مریم',
   email: 'maryam@example.com',
   phone: '09121234567',
}

const fill = (label: string, value: string) => {
   fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

beforeEach(() => {
   routerMock.push.mockClear()
   routerMock.refresh.mockClear()
   vi.unstubAllGlobals()
})

describe('owner form', () => {
   it('starts from the saved values', () => {
      render(<OwnerForm owner={owner} />)

      expect(screen.getByLabelText('نام و نام خانوادگی')).toHaveValue('مریم')
      expect(screen.getByLabelText('ایمیل')).toHaveValue('maryam@example.com')
      expect(screen.getByLabelText('شماره تماس')).toHaveValue('09121234567')
   })

   it('treats a missing value as an empty field, never the word null', () => {
      /* `name`, `email` and `phone` are nullable columns; `String(null)` would
         put «null» in the input and then save it back. The notice in the header
         also names the address, so it has an empty fallback of its own. */
      render(<OwnerForm owner={{ ...owner, name: null, email: null, phone: null }} />)

      expect(screen.getByLabelText('نام و نام خانوادگی')).toHaveValue('')
      expect(screen.getByLabelText('ایمیل')).toHaveValue('')
      expect(screen.getByLabelText('شماره تماس')).toHaveValue('')
   })

   it('sends a null name when the field is cleared', async () => {
      /* The column is nullable and the schema accepts `null`; an empty string
         would be a name of zero length, which the list renders as «—» anyway but
         which no reader expects in the database. */
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(Response.json({ status: 'ok' })))
      )
      const user = userEvent.setup()
      render(<OwnerForm owner={owner} />)

      fireEvent.change(screen.getByLabelText('نام و نام خانوادگی'), {
         target: { value: '' },
      })
      await user.click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

      const [, init] = vi.mocked(fetch).mock.calls[0] as unknown as [
         string,
         { body: string },
      ]
      expect(JSON.parse(init.body).name).toBeNull()
   })

   it('sends trimmed values and null for a cleared optional field', async () => {
      const fetchMock = vi.fn(() =>
         Promise.resolve(Response.json({ status: 'ok' }))
      )
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()
      render(<OwnerForm owner={owner} />)

      fill('نام و نام خانوادگی', '  مریم رضایی  ')
      fill('شماره تماس', ' '.repeat(3))
      await user.click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalled()
      })
      const [, init] = fetchMock.mock.calls[0] as unknown as [
         string,
         { body: string },
      ]
      expect(JSON.parse(init.body)).toEqual({
         name: 'مریم رضایی',
         email: 'maryam@example.com',
         phone: null,
      })
   })

   it('returns to the list after a save', async () => {
      /* The file is read-only after saving; leaving them on it with stale values
         invites a second save of the same edit. */
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(Response.json({ status: 'ok' })))
      )
      const user = userEvent.setup()
      render(<OwnerForm owner={owner} />)

      await user.click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

      await waitFor(() => {
         expect(routerMock.push).toHaveBeenCalledWith('/admin/users')
      })
      expect(routerMock.refresh).toHaveBeenCalled()
   })

   it('reports a failed save and stays on the form', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(new Response('', { status: 500 })))
      )
      const { toast } = await import('react-hot-toast')
      const user = userEvent.setup()
      render(<OwnerForm owner={owner} />)

      await user.click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalled()
      })
      expect(routerMock.push).not.toHaveBeenCalled()
   })

   it('reports a save that never reached the server', async () => {
      vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))))
      const { toast } = await import('react-hot-toast')
      const user = userEvent.setup()
      render(<OwnerForm owner={owner} />)

      await user.click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalled()
      })
   })

   it('mails the reset link without touching the profile', async () => {
      /* The button is not a submit: sending a link must not also save whatever
         was typed in the form. */
      const fetchMock = vi.fn(() =>
         Promise.resolve(Response.json({ status: 'sent' }))
      )
      vi.stubGlobal('fetch', fetchMock)
      const { toast } = await import('react-hot-toast')
      const user = userEvent.setup()
      render(<OwnerForm owner={owner} />)

      fill('نام و نام خانوادگی', 'تغییرنکرده')
      await user.click(screen.getByRole('button', { name: 'ارسال ایمیل بازنشانی رمز' }))

      await waitFor(() => {
         expect(toast.success).toHaveBeenCalled()
      })
      const [url, init] = fetchMock.mock.calls[0] as unknown as [
         string,
         { method: string },
      ]
      expect(url).toBe('/api/admin/owners/o1/reset-password')
      expect(init.method).toBe('POST')
      expect(fetchMock).toHaveBeenCalledTimes(1)
   })

   it('reports a mail that did not go out', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(new Response('', { status: 502 })))
      )
      const { toast } = await import('react-hot-toast')
      const user = userEvent.setup()
      render(<OwnerForm owner={owner} />)

      await user.click(screen.getByRole('button', { name: 'ارسال ایمیل بازنشانی رمز' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith('ارسال ایمیل بازنشانی انجام نشد.')
      })
   })

   it('saves an edited address', async () => {
      /* The email is the field the reset link goes to, so editing it is the one
         change on this form with a security consequence. */
      const fetchMock = vi.fn(() =>
         Promise.resolve(Response.json({ status: 'ok' }))
      )
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()
      render(<OwnerForm owner={owner} />)

      fireEvent.change(screen.getByLabelText('ایمیل'), {
         target: { value: 'new@example.com' },
      })
      await user.click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

      const [, init] = fetchMock.mock.calls[0] as unknown as [
         string,
         { body: string },
      ]
      expect(JSON.parse(init.body).email).toBe('new@example.com')
   })
})

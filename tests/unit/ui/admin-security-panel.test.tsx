/**
 * The security tab.
 *
 * It exists on the viewer's own file only, and both of its actions end the
 * session they were performed from. The tests pin the second half of each
 * failure — the message — because the route already distinguishes "wrong
 * password" from "this account has no password", and collapsing them in the UI
 * would send an OTP-only administrator round a loop that cannot end.
 */
import { SecurityPanel } from '@/app/admin/(dashboard)/users/[userId]/components/security-panel'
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

const fill = (label: RegExp | string, value: string) => {
   fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

const typeAll = () => {
   /* `getByLabelText` matches the whole label text, and «تکرار رمز جدید»
      contains «رمز جدید», so the new-password field is addressed by its
      autocomplete attribute rather than by a fragile regex. */
   fill('رمز فعلی', 'old-password')
   /* The three fields are distinguished by their label; «رمز جدید» is a prefix
      of «تکرار رمز جدید», so the confirmation is matched by its full text. */
   fill('تکرار رمز جدید', 'new-password-1234')
   fireEvent.change(screen.getByLabelText(/^رمز جدید/), {
      target: { value: 'new-password-1234' },
   })
}

beforeEach(() => {
   routerMock.push.mockClear()
   vi.unstubAllGlobals()
   vi.stubGlobal('confirm', vi.fn(() => true))
})

describe('security panel', () => {
   it('posts the three password fields and signs out on success', async () => {
      const fetchMock = vi.fn(() => Promise.resolve(Response.json({ status: 'changed' })))
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()
      render(<SecurityPanel userId="owner-1" />)

      typeAll()
      await user.click(screen.getByRole('button', { name: 'تغییر رمز عبور' }))

      await waitFor(() => {
         expect(routerMock.push).toHaveBeenCalledWith('/admin/login')
      })
      const [url] = fetchMock.mock.calls[0] as unknown as [string]
      expect(url).toBe('/api/admin/auth/change-password')
   })

   it('says the current password is wrong, not that the new one is', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({ message: 'CURRENT_PASSWORD_WRONG' }, { status: 403 })
            )
         )
      )
      const user = userEvent.setup()
      render(<SecurityPanel userId="owner-1" />)

      typeAll()
      await user.click(screen.getByRole('button', { name: 'تغییر رمز عبور' }))

      expect(await screen.findByText('رمز فعلی درست نیست.')).toBeInTheDocument()
      expect(routerMock.push).not.toHaveBeenCalled()
   })

   it('explains an OTP-only account instead of reporting a wrong password', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({ message: 'NO_PASSWORD_SET' }, { status: 409 })
            )
         )
      )
      const user = userEvent.setup()
      render(<SecurityPanel userId="owner-1" />)

      typeAll()
      await user.click(screen.getByRole('button', { name: 'تغییر رمز عبور' }))

      expect(
         await screen.findByText(/این حساب رمز ندارد/)
      ).toBeInTheDocument()
   })

   it('shows the length rule with its number', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json(
                  { message: 'PASSWORD_TOO_SHORT', errors: { minLength: 12 } },
                  { status: 400 }
               )
            )
         )
      )
      const user = userEvent.setup()
      render(<SecurityPanel userId="owner-1" />)

      typeAll()
      await user.click(screen.getByRole('button', { name: 'تغییر رمز عبور' }))

      expect(await screen.findByText(/۱۲ نویسه/)).toBeInTheDocument()
   })

   it('revokes the sessions only after the confirmation', async () => {
      /* Revoking signs the operator out of the browser they are using; a
         misclick must not do that. */
      const fetchMock = vi.fn(() => Promise.resolve(Response.json({ status: 'revoked' })))
      vi.stubGlobal('fetch', fetchMock)
      vi.mocked(globalThis.confirm).mockReturnValue(false)
      const user = userEvent.setup()
      render(<SecurityPanel userId="owner-1" />)

      await user.click(screen.getByRole('button', { name: 'خروج از همهٔ دستگاه‌ها' }))

      expect(fetchMock).not.toHaveBeenCalled()
   })

   it('revokes against the current user id', async () => {
      const fetchMock = vi.fn(() => Promise.resolve(Response.json({ status: 'revoked' })))
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()
      render(<SecurityPanel userId="owner-1" />)

      await user.click(screen.getByRole('button', { name: 'خروج از همهٔ دستگاه‌ها' }))

      await waitFor(() => {
         expect(routerMock.push).toHaveBeenCalledWith('/admin/login')
      })
      const [url] = fetchMock.mock.calls[0] as unknown as [string]
      expect(url).toBe('/api/admin/users/owner-1/revoke-sessions')
   })

   it('translates the other three password verdicts', async () => {
      const cases: [string, string][] = [
         ['PASSWORD_TOO_LONG', 'رمز کوتاه‌تر از حد مجاز است.'],
         ['PASSWORD_MISMATCH', 'تکرار رمز یکسان نیست.'],
         ['PASSWORD_UNCHANGED', 'رمز جدید با رمز فعلی یکسان است.'],
      ]

      for (const [code, message] of cases) {
         vi.stubGlobal(
            'fetch',
            vi.fn(() => Promise.resolve(Response.json({ message: code }, { status: 400 })))
         )
         const user = userEvent.setup()
         const { unmount } = render(<SecurityPanel userId="owner-1" />)

         typeAll()
         await user.click(screen.getByRole('button', { name: 'تغییر رمز عبور' }))

         expect(await screen.findByText(message)).toBeInTheDocument()
         unmount()
      }
   })

   it('says something on a network failure', async () => {
      vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))))
      const user = userEvent.setup()
      render(<SecurityPanel userId="owner-1" />)

      typeAll()
      await user.click(screen.getByRole('button', { name: 'تغییر رمز عبور' }))

      expect(await screen.findByText('تغییر رمز انجام نشد.')).toBeInTheDocument()
   })

   it('reports a failed session revoke instead of pretending it worked', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(new Response('', { status: 500 })))
      )
      const { toast } = await import('react-hot-toast')
      const user = userEvent.setup()
      render(<SecurityPanel userId="owner-1" />)

      await user.click(screen.getByRole('button', { name: 'خروج از همهٔ دستگاه‌ها' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith('بستن نشست‌ها انجام نشد.')
      })
      expect(routerMock.push).not.toHaveBeenCalled()
   })

   it('reports a revoke that never reached the server', async () => {
      vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))))
      const { toast } = await import('react-hot-toast')
      const user = userEvent.setup()
      render(<SecurityPanel userId="owner-1" />)

      await user.click(screen.getByRole('button', { name: 'خروج از همهٔ دستگاه‌ها' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith('بستن نشست‌ها انجام نشد.')
      })
   })

   it('falls back to a generic message for a code it does not know', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({ message: 'SOMETHING_NEW' }, { status: 400 })
            )
         )
      )
      const user = userEvent.setup()
      render(<SecurityPanel userId="owner-1" />)

      typeAll()
      await user.click(screen.getByRole('button', { name: 'تغییر رمز عبور' }))

      expect(await screen.findByText('تغییر رمز انجام نشد.')).toBeInTheDocument()
   })

   it('uses the server’s rule when it names one, not the built-in minimum', async () => {
      /* The exact number belongs to the route, which reads it from the password
         policy. Hard-coding it here would drift the day the policy changes. */
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json(
                  { message: 'PASSWORD_TOO_SHORT', errors: { minLength: 16 } },
                  { status: 400 }
               )
            )
         )
      )
      const user = userEvent.setup()
      render(<SecurityPanel userId="owner-1" />)

      typeAll()
      await user.click(screen.getByRole('button', { name: 'تغییر رمز عبور' }))

      /* ۱۶, not the built-in ۱۲ — the server's number won. */
      expect(await screen.findByText(/۱۶/)).toBeInTheDocument()
   })

   it('falls back to the built-in minimum when the server names no rule', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({ message: 'PASSWORD_TOO_SHORT' }, { status: 400 })
            )
         )
      )
      const user = userEvent.setup()
      render(<SecurityPanel userId="owner-1" />)

      typeAll()
      await user.click(screen.getByRole('button', { name: 'تغییر رمز عبور' }))

      /* PASSWORD_MIN_LENGTH (12), in Persian digits: the message names the
         built-in rule rather than falling through to the generic failure. */
      expect(await screen.findByText(/۱۲/)).toBeInTheDocument()
   })

   it('still reports a refusal whose body is not JSON', async () => {
      /* The `.catch(() => ({}))` on the body: a proxy's HTML error page must
         become the generic message, not an unhandled parse error. */
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(new Response('<html>', { status: 400 })))
      )
      const user = userEvent.setup()
      render(<SecurityPanel userId="owner-1" />)

      typeAll()
      await user.click(screen.getByRole('button', { name: 'تغییر رمز عبور' }))

      expect(await screen.findByText('تغییر رمز انجام نشد.')).toBeInTheDocument()
   })
})

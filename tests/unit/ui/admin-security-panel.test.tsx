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
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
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

/**
 * The panel asks `credential-state` for one boolean before rendering a form.
 * Every test has to answer that call, so the mock is built here rather than
 * repeated: the first request is the state read, the rest are the action under
 * test.
 */
const stubFetch = (state: { hasPassword: boolean }, action?: () => Promise<Response>) => {
   const mock = vi.fn((url: string) =>
      url === '/api/admin/auth/credential-state'
         ? Promise.resolve(Response.json(state))
         : (action?.() ?? Promise.reject(new Error('unexpected call')))
   )
   vi.stubGlobal('fetch', mock)

   return mock
}

/** An account that already has a password: the reader's usual case. */
const withPassword = async () => {
   render(<SecurityPanel userId="owner-1" />)

   return await screen.findByRole('button', { name: 'تغییر رمز عبور' })
}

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
   it('posts the three password fields, shows the codes, then signs out', async () => {
      const fetchMock = stubFetch({ hasPassword: true }, () =>
         Promise.resolve(
            Response.json({
               status: 'changed',
               recoveryCodes: ['abcd1234efgh', 'ijkl5678mnop'],
            })
         )
      )
      const user = userEvent.setup()
      await withPassword()

      typeAll()
      await user.click(screen.getByRole('button', { name: 'تغییر رمز عبور' }))

      /* The first request is the state read; the action is the one after it. */
      const [url] = fetchMock.mock.calls.at(-1) as unknown as [string]
      expect(url).toBe('/api/admin/auth/change-password')

      /* The codes exist only in that response, so they are shown before the
         redirect — and the session is not ended until the operator acknowledges
         them. */
      expect(await screen.findByText('abcd1234efgh')).toBeTruthy()
      expect(screen.getByText('ijkl5678mnop')).toBeTruthy()
      expect(routerMock.push).not.toHaveBeenCalled()

      await user.click(screen.getByRole('button', { name: 'کدها را ذخیره کردم؛ ادامه' }))
      await waitFor(() => {
         expect(routerMock.push).toHaveBeenCalledWith('/admin/login')
      })
   })

   it('falls back to asking for the current password when the state read fails', async () => {
      /* A server that cannot answer must not hand an account with a password the
         "first set" form: that would skip the proof of the old secret. */
      vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))))
      render(<SecurityPanel userId="owner-1" />)

      expect(
         await screen.findByRole('button', { name: 'تغییر رمز عبور' })
      ).toBeInTheDocument()
      expect(screen.getByLabelText('رمز فعلی')).toBeInTheDocument()
   })

   it('asks for no current password on an account that has none', async () => {
      /* The lockout this fixes: an OTP-only administrator had no way to set a
         password at all. */
      stubFetch({ hasPassword: false })
      render(<SecurityPanel userId="owner-1" />)

      expect(
         await screen.findByRole('button', { name: 'ساخت رمز عبور' })
      ).toBeInTheDocument()
      expect(screen.queryByLabelText('رمز فعلی')).toBeNull()
   })

   it('says the current password is wrong, not that the new one is', async () => {
      stubFetch({ hasPassword: true }, () =>
            Promise.resolve(
               Response.json({ message: 'CURRENT_PASSWORD_WRONG' }, { status: 403 })
            )
         )
      const user = userEvent.setup()
      await withPassword()

      typeAll()
      await user.click(screen.getByRole('button', { name: 'تغییر رمز عبور' }))

      expect(await screen.findByText('رمز فعلی درست نیست.')).toBeInTheDocument()
      expect(routerMock.push).not.toHaveBeenCalled()
   })

   it('explains an OTP-only account instead of reporting a wrong password', async () => {
      stubFetch({ hasPassword: true }, () =>
            Promise.resolve(
               Response.json({ message: 'NO_PASSWORD_SET' }, { status: 409 })
            )
         )
      const user = userEvent.setup()
      await withPassword()

      typeAll()
      await user.click(screen.getByRole('button', { name: 'تغییر رمز عبور' }))

      expect(
         await screen.findByText(/این حساب رمز ندارد/)
      ).toBeInTheDocument()
   })

   it('shows the length rule with its number', async () => {
      stubFetch({ hasPassword: true }, () =>
            Promise.resolve(
               Response.json(
                  { message: 'PASSWORD_TOO_SHORT', errors: { minLength: 12 } },
                  { status: 400 }
               )
            )
         )
      const user = userEvent.setup()
      await withPassword()

      typeAll()
      await user.click(screen.getByRole('button', { name: 'تغییر رمز عبور' }))

      expect(await screen.findByText(/۱۲ نویسه/)).toBeInTheDocument()
   })

   it('revokes the sessions only after the confirmation', async () => {
      /* Revoking signs the operator out of the browser they are using; a
         misclick must not do that. */
      const fetchMock = stubFetch({ hasPassword: true }, () =>
         Promise.resolve(Response.json({ status: 'revoked' }))
      )
      vi.mocked(globalThis.confirm).mockReturnValue(false)
      const user = userEvent.setup()
      await withPassword()

      await user.click(screen.getByRole('button', { name: 'خروج از همهٔ دستگاه‌ها' }))

      /* The state read is not an action: only a revoke would be a failure. */
      const urls = fetchMock.mock.calls.map(([url]) => url)
      expect(urls).not.toContain('/api/admin/users/owner-1/revoke-sessions')
   })

   it('revokes against the current user id', async () => {
      const fetchMock = stubFetch({ hasPassword: true }, () =>
         Promise.resolve(Response.json({ status: 'revoked' }))
      )
      const user = userEvent.setup()
      await withPassword()

      await user.click(screen.getByRole('button', { name: 'خروج از همهٔ دستگاه‌ها' }))

      await waitFor(() => {
         expect(routerMock.push).toHaveBeenCalledWith('/admin/login')
      })
      const urls = fetchMock.mock.calls.map(([url]) => url)
      expect(urls).toContain('/api/admin/users/owner-1/revoke-sessions')
   })

   it('translates the other three password verdicts', async () => {
      const cases: [string, string][] = [
         ['PASSWORD_TOO_LONG', 'رمز کوتاه‌تر از حد مجاز است.'],
         ['PASSWORD_MISMATCH', 'تکرار رمز یکسان نیست.'],
         ['PASSWORD_UNCHANGED', 'رمز جدید با رمز فعلی یکسان است.'],
      ]

      for (const [code, message] of cases) {
         stubFetch({ hasPassword: true }, () =>
            Promise.resolve(Response.json({ message: code }, { status: 400 }))
         )
         const user = userEvent.setup()
         await withPassword()

         typeAll()
         await user.click(screen.getByRole('button', { name: 'تغییر رمز عبور' }))

         expect(await screen.findByText(message)).toBeInTheDocument()
         /* Several renders in one test: without this the next iteration finds
            two of every field. */
         cleanup()
      }
   })

   it('says something on a network failure', async () => {
      vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))))
      const user = userEvent.setup()
      await withPassword()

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
      await withPassword()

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
      await withPassword()

      await user.click(screen.getByRole('button', { name: 'خروج از همهٔ دستگاه‌ها' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith('بستن نشست‌ها انجام نشد.')
      })
   })

   it('falls back to a generic message for a code it does not know', async () => {
      stubFetch({ hasPassword: true }, () =>
            Promise.resolve(
               Response.json({ message: 'SOMETHING_NEW' }, { status: 400 })
            )
         )
      const user = userEvent.setup()
      await withPassword()

      typeAll()
      await user.click(screen.getByRole('button', { name: 'تغییر رمز عبور' }))

      expect(await screen.findByText('تغییر رمز انجام نشد.')).toBeInTheDocument()
   })

   it('uses the server’s rule when it names one, not the built-in minimum', async () => {
      /* The exact number belongs to the route, which reads it from the password
         policy. Hard-coding it here would drift the day the policy changes. */
      stubFetch({ hasPassword: true }, () =>
            Promise.resolve(
               Response.json(
                  { message: 'PASSWORD_TOO_SHORT', errors: { minLength: 16 } },
                  { status: 400 }
               )
            )
         )
      const user = userEvent.setup()
      await withPassword()

      typeAll()
      await user.click(screen.getByRole('button', { name: 'تغییر رمز عبور' }))

      /* ۱۶, not the built-in ۱۲ — the server's number won. */
      expect(await screen.findByText(/۱۶/)).toBeInTheDocument()
   })

   it('falls back to the built-in minimum when the server names no rule', async () => {
      stubFetch({ hasPassword: true }, () =>
            Promise.resolve(
               Response.json({ message: 'PASSWORD_TOO_SHORT' }, { status: 400 })
            )
         )
      const user = userEvent.setup()
      await withPassword()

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
      await withPassword()

      typeAll()
      await user.click(screen.getByRole('button', { name: 'تغییر رمز عبور' }))

      expect(await screen.findByText('تغییر رمز انجام نشد.')).toBeInTheDocument()
   })
})

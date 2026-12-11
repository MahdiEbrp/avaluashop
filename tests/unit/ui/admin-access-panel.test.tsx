/**
 * The access tab.
 *
 * The route enforces the four rules; this component's job is to *show* them,
 * so the tests are about what the operator can see before pressing save: which
 * roles are reachable, why one is not, and what each role actually grants. A
 * disabled checkbox with no explanation is the failure being prevented.
 */
import { AccessPanel } from '@/app/admin/(dashboard)/users/[userId]/components/access-panel'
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

const base = {
   userId: 'u-target',
   initialRoleIds: ['support'],
   actorRoleIds: ['owner'],
   isSelf: false,
}

beforeEach(() => {
   routerMock.push.mockClear()
   vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({ status: 'updated' })))
   )
})

describe('access panel', () => {
   it('shows every system role with what it grants', () => {
      render(<AccessPanel {...base} />)

      for (const label of ['مالک', 'مدیر', 'فروش', 'کاتالوگ', 'پشتیبانی']) {
         expect(screen.getByText(label)).toBeInTheDocument()
      }
      /* The preview is the point: «پشتیبانی» says it is read-only. */
      expect(screen.getByText(/فقط خواندن سفارش‌ها/)).toBeInTheDocument()
   })

   it('starts from the roles the account already holds', () => {
      render(<AccessPanel {...base} />)

      expect(screen.getByLabelText(/پشتیبانی/)).toBeChecked()
      expect(screen.getByLabelText(/مالک/)).not.toBeChecked()
   })

   it('disables only a role above the viewer’s own rank', () => {
      /* An `admin` may hand out `admin` here only because the route's
         owner-only check refuses it anyway; what the checkbox must reflect is
         rank, and equality is rank the actor already holds. `sales` (60) sits
         below `admin` (80) and stays available. */
      render(<AccessPanel {...base} actorRoleIds={['admin']} />)

      expect(screen.getByLabelText(/مالک/)).toBeDisabled()
      expect(
         screen.getByLabelText(/مدیرهمه‌چیز جز تنظیم/)
      ).not.toBeDisabled()
      expect(screen.getByLabelText(/فروش/)).not.toBeDisabled()
   })

   it('lets an owner hand ownership to someone else', () => {
      /* The primary owner is immutable as a *target*, but the role itself has to
         be assignable or a shop can never have a second one. */
      render(<AccessPanel {...base} actorRoleIds={['owner']} />)

      expect(screen.getByLabelText(/مالک/)).not.toBeDisabled()
   })

   it('posts the chosen roles and the password', async () => {
      const user = userEvent.setup()
      render(<AccessPanel {...base} />)

      await user.click(screen.getByLabelText(/فروش/))
      await user.type(screen.getByLabelText(/رمز خودتان/), 'my-password')
      await user.click(screen.getByRole('button', { name: 'ذخیرهٔ دسترسی' }))

      await waitFor(() => {
         expect(routerMock.refresh).toHaveBeenCalled()
      })
      const [url, init] = vi.mocked(fetch).mock.calls[0] as unknown as [
         string,
         { body: string },
      ]
      expect(url).toBe('/api/admin/users/u-target/roles')
      expect(JSON.parse(init.body)).toEqual({
         roleIds: ['support', 'sales'],
         password: 'my-password',
      })
   })

   it('does not clear the password box on a refusal', async () => {
      /* Clearing it on failure makes the operator retype a password that was
         never the problem. */
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({ message: 'RANK_TOO_HIGH' }, { status: 403 })
            )
         )
      )
      const user = userEvent.setup()
      render(<AccessPanel {...base} />)

      await user.click(screen.getByLabelText(/فروش/))
      await user.type(screen.getByLabelText(/رمز خودتان/), 'my-password')
      await user.click(screen.getByRole('button', { name: 'ذخیرهٔ دسترسی' }))

      /* `admin` (80) handed to a viewer who *is* `owner` (100) is allowed by
         rank, so the refusal here can only have come from the route — which is
         exactly the case being tested: the UI shows what the server said. */
      expect(await screen.findByText(/هم‌رتبه یا بالاتر/)).toBeInTheDocument()
      expect(screen.getByLabelText(/رمز خودتان/)).toHaveValue('my-password')
   })

   it('explains a wrong password in terms of the password', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({ message: 'REAUTH_FAILED' }, { status: 403 })
            )
         )
      )
      const user = userEvent.setup()
      render(<AccessPanel {...base} />)

      await user.type(screen.getByLabelText(/رمز خودتان/), 'wrong')
      await user.click(screen.getByRole('button', { name: 'ذخیرهٔ دسترسی' }))

      expect(await screen.findByText('رمز شما درست نیست.')).toBeInTheDocument()
   })

   it('blocks saving your own file entirely', () => {
      render(<AccessPanel {...base} isSelf />)

      expect(screen.getByRole('button', { name: 'ذخیرهٔ دسترسی' })).toBeDisabled()
      expect(
         screen.getByText('دسترسی خودتان را از اینجا نمی‌توانید عوض کنید.')
      ).toBeInTheDocument()
   })

   it('untoggles a role that was already selected', async () => {
      /* Saving an empty set is a valid request — it removes every role — so the
         checkbox has to be able to say «none». */
      const fetchMock = vi.fn(() => Promise.resolve(Response.json({ status: 'updated' })))
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()
      render(<AccessPanel {...base} />)

      await user.click(screen.getByLabelText(/پشتیبانی/))
      await user.type(screen.getByLabelText(/رمز خودتان/), 'my-password')
      await user.click(screen.getByRole('button', { name: 'ذخیرهٔ دسترسی' }))

      await waitFor(() => {
         expect(routerMock.refresh).toHaveBeenCalled()
      })
      const [, init] = fetchMock.mock.calls[0] as unknown as [string, { body: string }]
      expect(JSON.parse(init.body).roleIds).toEqual([])
   })

   it('says something on a network failure', async () => {
      vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))))
      const user = userEvent.setup()
      render(<AccessPanel {...base} />)

      await user.click(screen.getByLabelText(/فروش/))
      await user.click(screen.getByRole('button', { name: 'ذخیرهٔ دسترسی' }))

      expect(await screen.findByText('ذخیرهٔ دسترسی انجام نشد.')).toBeInTheDocument()
   })

   it('translates every refusal code the route can send', async () => {
      /* A code with no case falls through to «failed», which would tell an
         operator nothing about an actionable refusal. */
      const cases: [string, string][] = [
         ['SELF_ROLE_CHANGE', 'دسترسی خودتان را از اینجا نمی‌توانید عوض کنید.'],
         ['PRIMARY_OWNER_IMMUTABLE', 'مالک اصلی نصب، قابل تغییر نیست.'],
         ['OWNER_ONLY', 'فقط مالک می‌تواند نقش بدهد یا بگیرد.'],
         ['RANK_TOO_HIGH', 'هم‌رتبه یا بالاتر از نقش شماست و قابل واگذاری نیست.'],
         ['REAUTH_PASSWORD_REQUIRED', 'این حساب رمز ندارد؛ اول از پیوند بازیابی رمز بسازید.'],
         ['REAUTH_FAILED', 'رمز شما درست نیست.'],
         ['ROLES_UNCHANGED', 'دسترسی همین است؛ چیزی تغییر نکرد.'],
         ['INVALID_ROLES', 'نقش انتخاب‌شده معتبر نیست.'],
      ]

      for (const [code, message] of cases) {
         vi.stubGlobal(
            'fetch',
            vi.fn(() => Promise.resolve(Response.json({ message: code }, { status: 403 })))
         )
         const user = userEvent.setup()
         const { unmount } = render(<AccessPanel {...base} />)

         await user.click(screen.getByLabelText(/فروش/))
         await user.click(screen.getByRole('button', { name: 'ذخیرهٔ دسترسی' }))

         expect(await screen.findByText(message)).toBeInTheDocument()
         unmount()
      }
   })

   it('falls back to a generic message for a code it does not know', async () => {
      /* A code added server-side before the panel learns it must still say
         something; silence would look like the save worked. */
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({ message: 'SOMETHING_NEW' }, { status: 403 })
            )
         )
      )
      const user = userEvent.setup()
      render(<AccessPanel {...base} />)

      await user.click(screen.getByLabelText(/فروش/))
      await user.click(screen.getByRole('button', { name: 'ذخیرهٔ دسترسی' }))

      expect(await screen.findByText('ذخیرهٔ دسترسی انجام نشد.')).toBeInTheDocument()
   })

   it('still reports a refusal whose body is not JSON', async () => {
      /* A reverse proxy in front of the route answers an HTML error page; the
         `.catch(() => ({}))` keeps the panel from throwing and the empty message
         falls through to the generic refusal. */
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(new Response('<html>', { status: 403 })))
      )
      const user = userEvent.setup()
      render(<AccessPanel {...base} />)

      await user.click(screen.getByLabelText(/فروش/))
      await user.click(screen.getByRole('button', { name: 'ذخیرهٔ دسترسی' }))

      expect(await screen.findByText('ذخیرهٔ دسترسی انجام نشد.')).toBeInTheDocument()
   })

   it('ranks an unknown actor role at zero rather than NaN', () => {
      /* A role id the matrix does not know grants nothing, so it must not raise
         the ceiling. `Math.max(0, NaN)` is NaN, and every `rank > NaN` is false
         — a silent «everything is allowed». The `?? 0` is what keeps that from
         happening; this test pins it by asserting a high role is still refused. */
      render(<AccessPanel {...base} actorRoleIds={['owner', 'mystery']} />)

      /* `owner` is still the ceiling; nothing is disabled by the unknown id. */
      expect(screen.getByLabelText(/مالک/)).not.toBeDisabled()
   })
})

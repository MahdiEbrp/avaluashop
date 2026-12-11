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

   it('disables a role at or above the viewer’s own rank', () => {
      /* An `admin` cannot mint an `admin`; the checkbox says so rather than
         failing on save. */
      render(<AccessPanel {...base} actorRoleIds={['admin']} />)

      expect(screen.getByLabelText(/مدیر/)).toBeDisabled()
      expect(screen.getByLabelText(/مالک/)).toBeDisabled()
      expect(screen.getByLabelText(/فروش/)).not.toBeDisabled()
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

      /* The same sentence appears under the disabled checkbox and as the
         error; both being true is the point. */
      const matches = await screen.findAllByText(/هم‌رتبه یا بالاتر/)
      expect(matches.length).toBeGreaterThan(1)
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
})

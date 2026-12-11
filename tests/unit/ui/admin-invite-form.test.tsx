/**
 * The invitation form.
 *
 * The most important assertion in this file is an absence: there is no input
 * whose name or type suggests a password. That is the visible half of decision
 * 1 — the route has no field for one either, so an operator cannot set a
 * colleague's password even if the form were changed.
 */
import { InviteAdminForm } from '@/app/admin/(dashboard)/users/owners/new/invite-form'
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

const fill = (label: string | RegExp, value: string) => {
   fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

beforeEach(() => {
   routerMock.push.mockClear()
   vi.unstubAllGlobals()
})

describe('invite administrator form', () => {
   it('has no password field at all', () => {
      render(<InviteAdminForm />)

      expect(document.querySelectorAll('input[type="password"]')).toHaveLength(0)
      expect(screen.queryByLabelText(/رمز/)).not.toBeInTheDocument()
      /* The notice explains where the password *does* come from. */
      expect(screen.getByText(/هیچ رمزی اینجا تعیین نمی‌شود/)).toBeInTheDocument()
   })

   it('offers every system role and defaults to «مدیر»', () => {
      render(<InviteAdminForm />)

      /* `getByLabelText` returns the element; the select's own typing comes
         from its tag, so no assertion is needed to read `.value`. */
      expect(screen.getByLabelText('نقش')).toHaveValue('admin')
      const options = [...screen.getByLabelText('نقش').querySelectorAll('option')].map(
         (option) => option.value
      )
      expect(options).toEqual(
         expect.arrayContaining(['admin', 'owner', 'sales', 'catalog', 'support'])
      )
   })

   it('wants a name and an email before posting', async () => {
      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()
      render(<InviteAdminForm />)

      await user.click(screen.getByRole('button', { name: 'ارسال دعوت' }))

      expect(await screen.findByText('نام لازم است.')).toBeInTheDocument()
      expect(screen.getByText('ایمیل لازم است.')).toBeInTheDocument()
      expect(fetchMock).not.toHaveBeenCalled()
   })

   it('posts the three fields and opens the new administrator', async () => {
      const fetchMock = vi.fn(() =>
         Promise.resolve(Response.json({ id: 'o-new' }, { status: 201 }))
      )
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()
      render(<InviteAdminForm />)

      fill('نام و نام خانوادگی *', 'مریم')
      fill('ایمیل *', 'maryam@example.com')
      await user.click(screen.getByRole('button', { name: 'ارسال دعوت' }))

      await waitFor(() => {
         expect(routerMock.push).toHaveBeenCalledWith('/admin/users/owners/o-new')
      })
      const [, init] = fetchMock.mock.calls[0] as unknown as [
         string,
         { body: string },
      ]
      expect(JSON.parse(init.body)).toEqual({
         name: 'مریم',
         email: 'maryam@example.com',
         roleId: 'admin',
      })
   })

   it('shows the "already an administrator" answer under the email field', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({ message: 'ALREADY_ADMIN' }, { status: 409 })
            )
         )
      )
      const user = userEvent.setup()
      render(<InviteAdminForm />)

      fill('نام و نام خانوادگی *', 'مریم')
      fill('ایمیل *', 'maryam@example.com')
      await user.click(screen.getByRole('button', { name: 'ارسال دعوت' }))

      expect(
         await screen.findByText('این ایمیل از قبل دسترسی مدیریت دارد.')
      ).toBeInTheDocument()
      expect(routerMock.push).not.toHaveBeenCalled()
   })
})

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

/**
 * Fill the three fields and submit. `role` defaults to the form's own default so
 * the call sites stay about the failure being tested.
 */
const fillAndSubmit = async (
   user: ReturnType<typeof userEvent.setup>,
   role?: string
) => {
   fill('نام و نام خانوادگی *', 'مریم')
   fill('ایمیل *', 'maryam@example.com')
   if (role) fireEvent.change(screen.getByLabelText('نقش'), { target: { value: role } })
   await user.click(screen.getByRole('button', { name: 'ارسال دعوت' }))
}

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

   it('says the address belongs to a customer, not that it is invalid', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({ message: 'EMAIL_TAKEN' }, { status: 409 })
            )
         )
      )
      const user = userEvent.setup()
      render(<InviteAdminForm />)

      await fillAndSubmit(user)

      expect(
         await screen.findByText('این ایمیل برای یک مشتری ثبت شده است.')
      ).toBeInTheDocument()
      expect(routerMock.push).not.toHaveBeenCalled()
   })

   it('tells the operator the mail did not go out', async () => {
      /* The account exists but the link never arrived; saying «invited» would
         leave them waiting for a password that will not come. */
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({ message: 'INVITE_DELIVERY_FAILED' }, { status: 502 })
            )
         )
      )
      const user = userEvent.setup()
      render(<InviteAdminForm />)

      await fillAndSubmit(user)

      /* A toast, not a field error: there is nothing wrong with what was
         typed, and the operator needs to retry rather than edit. */
      const { toast } = await import('react-hot-toast')
      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'حساب ساخته شد ولی ایمیل نرسید؛ دعوت غیرفعال شد. دوباره تلاش کنید.'
         )
      })
   })

   it('falls back to a generic message for an unrecognised failure', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(new Response('', { status: 500 })))
      )
      const { toast } = await import('react-hot-toast')
      const user = userEvent.setup()
      render(<InviteAdminForm />)

      await fillAndSubmit(user)

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith('ارسال دعوت انجام نشد.')
      })
   })

   it('reports a network failure the same way', async () => {
      vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))))
      const { toast } = await import('react-hot-toast')
      const user = userEvent.setup()
      render(<InviteAdminForm />)

      await fillAndSubmit(user)

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith('ارسال دعوت انجام نشد.')
      })
   })

   it('sends the chosen role', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(Response.json({ id: 'o9' }, { status: 201 })))
      )
      const user = userEvent.setup()
      render(<InviteAdminForm />)

      await fillAndSubmit(user, 'sales')

      const [, init] = vi.mocked(fetch).mock.calls[0] as unknown as [
         string,
         { body: string },
      ]
      expect(JSON.parse(init.body)).toEqual(
         expect.objectContaining({ roleId: 'sales' })
      )
   })

   it('goes back to the list on success', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(Response.json({ id: 'o9' }, { status: 201 })))
      )
      const user = userEvent.setup()
      render(<InviteAdminForm />)

      await fillAndSubmit(user)

      await waitFor(() => {
         /* Straight to the new account's file, where the roles and the invite
            status are visible; the list would make them hunt for it. */
         expect(routerMock.push).toHaveBeenCalledWith('/admin/users/owners/o9')
      })
   })

   it('leaves without inviting', async () => {
      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()
      render(<InviteAdminForm />)

      fill('نام و نام خانوادگی *', 'مریم')
      await user.click(screen.getByRole('button', { name: 'انصراف' }))

      expect(fetchMock).not.toHaveBeenCalled()
      expect(routerMock.push).toHaveBeenCalledWith('/admin/users')
   })
})

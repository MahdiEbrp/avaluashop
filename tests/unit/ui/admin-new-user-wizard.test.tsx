/**
 * The three-step customer wizard.
 *
 * The steps are ordered by cost of repair, and the tests below pin that order
 * rather than the markup: identity cannot be skipped, a half-filled address is
 * refused, and nothing is posted until the last step. The last one matters most
 * — a wizard that posts at step one leaves a customer row behind when the
 * operator gives up at step two.
 */
import { NewCustomerWizard } from '@/app/admin/(dashboard)/users/new/wizard'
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

describe('new customer wizard', () => {
   it('starts on identity and will not advance with a name only', async () => {
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      fill('نام و نام خانوادگی *', 'سارا')
      await user.click(screen.getByRole('button', { name: 'بعدی' }))

      /* No email and no phone: the shared contact rule refuses, and the message
         lands on the email field. */
      expect(
         await screen.findByText(/دست‌کم یکی از ایمیل یا شمارهٔ موبایل/)
      ).toBeInTheDocument()
      expect(screen.getByText('هویت و تماس')).toBeInTheDocument()
   })

   it('advances with a phone number and no email', async () => {
      /* The whole point of the contact rule: a phone-only customer is valid. */
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      fill('نام و نام خانوادگی *', 'سارا')
      fill('شماره تماس', '09121234567')
      await user.click(screen.getByRole('button', { name: 'بعدی' }))

      /* «نشانی» is both the step label and the field label, so the assertion
         is on the field, which only the address step renders. */
      expect(await screen.findByLabelText('شهر')).toBeInTheDocument()
   })

   it('refuses a street with no city', async () => {
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      fill('نام و نام خانوادگی *', 'سارا')
      fill('شماره تماس', '09121234567')
      await user.click(screen.getByRole('button', { name: 'بعدی' }))
      fill('نشانی', 'خیابان ولیعصر')
      await user.click(screen.getByRole('button', { name: 'بعدی' }))

      expect(await screen.findByText('شهر را وارد کنید.')).toBeInTheDocument()
   })

   it('skips an entirely empty address', async () => {
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      fill('نام و نام خانوادگی *', 'سارا')
      fill('شماره تماس', '09121234567')
      await user.click(screen.getByRole('button', { name: 'بعدی' }))
      await user.click(screen.getByRole('button', { name: 'بعدی' }))

      expect(await screen.findByText(/بدون رمز/)).toBeInTheDocument()
   })

   it('posts nothing until the last step', async () => {
      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      fill('نام و نام خانوادگی *', 'سارا')
      fill('شماره تماس', '09121234567')
      await user.click(screen.getByRole('button', { name: 'بعدی' }))
      await user.click(screen.getByRole('button', { name: 'بعدی' }))

      expect(fetchMock).not.toHaveBeenCalled()
   })

   it('submits the phone-only customer and opens the new file', async () => {
      const fetchMock = vi.fn(() =>
         Promise.resolve(Response.json({ id: 'u-new' }, { status: 201 }))
      )
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      fill('نام و نام خانوادگی *', 'سارا')
      fill('شماره تماس', '۰۹۱۲۱۲۳۴۵۶۷')
      await user.click(screen.getByRole('button', { name: 'بعدی' }))
      await user.click(screen.getByRole('button', { name: 'بعدی' }))
      await user.click(screen.getByRole('button', { name: 'ساخت مشتری' }))

      await waitFor(() => {
         expect(routerMock.push).toHaveBeenCalledWith('/admin/users/u-new')
      })
      const [, init] = fetchMock.mock.calls[0] as unknown as [
         string,
         { body: string },
      ]
      const body = JSON.parse(init.body) as Record<string, unknown>
      expect(body).toMatchObject({ name: 'سارا', phone: '۰۹۱۲۱۲۳۴۵۶۷' })
      /* A wizard must never send a password: the route has no field for one. */
      expect(JSON.stringify(body)).not.toContain('password')
   })

   it('shows a taken email under the field, not as a toast', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({ message: 'EMAIL_TAKEN' }, { status: 409 })
            )
         )
      )
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      fill('نام و نام خانوادگی *', 'سارا')
      fill('ایمیل', 'sara@example.com')
      await user.click(screen.getByRole('button', { name: 'بعدی' }))
      await user.click(screen.getByRole('button', { name: 'بعدی' }))
      await user.click(screen.getByRole('button', { name: 'ساخت مشتری' }))

      /* The error belongs to the email field on step one, so the wizard jumps
         back there to show it — a message on a step that does not hold that
         field would be invisible. */
      expect(
         await screen.findByText('این ایمیل قبلاً ثبت شده است.')
      ).toBeInTheDocument()
      expect(await screen.findByLabelText('ایمیل')).toBeInTheDocument()
      expect(routerMock.push).not.toHaveBeenCalled()
   })
})

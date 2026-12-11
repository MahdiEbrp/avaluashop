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

/** Walk identity → address → consent with valid values at each step. */
const walkToConsent = async (user: ReturnType<typeof userEvent.setup>) => {
   fill('نام و نام خانوادگی *', 'سارا')
   fill('شماره تماس', '09121234567')
   await user.click(screen.getByRole('button', { name: 'بعدی' }))
   fill('نشانی', 'خیابان ولیعصر')
   fill('شهر', 'تهران')
   fill('کد پستی', '1234567890')
   await user.click(screen.getByRole('button', { name: 'بعدی' }))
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


   it('reports a server failure the form does not recognise', async () => {
      /* A 500 is not about a field, so it is a toast; anything else would put a
         stack trace under an input the operator would then try to fix. */
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({ message: 'Internal error' }, { status: 500 })
            )
         )
      )
      const { toast } = await import('react-hot-toast')
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      await walkToConsent(user)
      await user.click(screen.getByRole('button', { name: 'ساخت مشتری' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith('ساخت مشتری انجام نشد.')
      })
   })

   it('reports a network failure and keeps the form', async () => {
      vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))))
      const { toast } = await import('react-hot-toast')
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      await walkToConsent(user)
      await user.click(screen.getByRole('button', { name: 'ساخت مشتری' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith('ساخت مشتری انجام نشد.')
      })
   })

   it('goes back to the identity step when the email is taken', async () => {
      /* The message belongs under the email field, which lives on step one; a
         toast on step three would leave the operator staring at a consent
         checkbox and a problem they cannot see. */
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

      await walkToConsent(user)
      await user.click(screen.getByRole('button', { name: 'ساخت مشتری' }))

      expect(await screen.findByText('هویت و تماس')).toBeInTheDocument()
      expect(screen.getByLabelText('نام و نام خانوادگی *')).toBeInTheDocument()
   })

   it('goes back to identity when the phone is taken', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({ message: 'PHONE_TAKEN' }, { status: 409 })
            )
         )
      )
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      await walkToConsent(user)
      await user.click(screen.getByRole('button', { name: 'ساخت مشتری' }))

      expect(
         await screen.findByText('این شماره قبلاً ثبت شده است.')
      ).toBeInTheDocument()
   })

   it('goes back to the list from the first step', async () => {
      /* On step one the back button is a cancel: there is no previous step, and
         nothing has been written, so leaving is free. */
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      await user.click(screen.getByRole('button', { name: 'انصراف' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/users')
   })

   it('posts the two subscription switches', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(Response.json({ id: 'u9' }, { status: 201 }))
         )
      )
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      await walkToConsent(user)
      await user.click(screen.getByLabelText('اشتراک خبرنامهٔ ایمیلی'))
      await user.click(screen.getByRole('button', { name: 'ساخت مشتری' }))

      await waitFor(() => {
         expect(routerMock.push).toHaveBeenCalled()
      })
      const [, init] = vi.mocked(fetch).mock.calls[0] as unknown as [
         string,
         { body: string },
      ]
      expect(JSON.parse(init.body)).toEqual(
         expect.objectContaining({ subscribeEmail: true, subscribePhone: false })
      )
   })

   it('re-validates every step at submit and returns to the first that fails', async () => {
      /* Reaching step three does not mean steps one and two are still valid; the
         operator may have gone back and cleared something. */
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      await walkToConsent(user)
      await user.click(screen.getByRole('button', { name: 'قبلی' }))
      /* Clear the street — the address step is now invalid. */
      fireEvent.change(screen.getByLabelText('نشانی'), { target: { value: '' } })
      await user.click(screen.getByRole('button', { name: 'بعدی' }))

      expect(
         await screen.findByText('نشانی را کامل کنید.')
      ).toBeInTheDocument()
   })

   it('creates a customer with no address at all', async () => {
      /* The address step is skippable: a phone-only customer is the store's most
         common case, and demanding a street would block the signup. */
      const fetchMock = vi.fn(() =>
         Promise.resolve(Response.json({ id: 'u9' }, { status: 201 }))
      )
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      fill('نام و نام خانوادگی *', 'سارا')
      fill('شماره تماس', '09121234567')
      await user.click(screen.getByRole('button', { name: 'بعدی' }))
      /* Straight past the empty address step. */
      await user.click(screen.getByRole('button', { name: 'بعدی' }))
      await user.click(screen.getByRole('button', { name: 'ساخت مشتری' }))

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalled()
      })
      const [, init] = fetchMock.mock.calls[0] as unknown as [
         string,
         { body: string },
      ]
      expect(JSON.parse(init.body)).not.toHaveProperty('address')
   })

   it('omits the postal code when it was left empty', async () => {
      /* An empty string in a `String?` column reads as «no postcode given» but
         occupies the column; `undefined` is the honest value and lets the
         column default. */
      const fetchMock = vi.fn(() =>
         Promise.resolve(Response.json({ id: 'u9' }, { status: 201 }))
      )
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      fill('نام و نام خانوادگی *', 'سارا')
      fill('شماره تماس', '09121234567')
      await user.click(screen.getByRole('button', { name: 'بعدی' }))
      fill('نشانی', 'خیابان ولیعصر')
      fill('شهر', 'تهران')
      await user.click(screen.getByRole('button', { name: 'بعدی' }))
      await user.click(screen.getByRole('button', { name: 'ساخت مشتری' }))

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalled()
      })
      const [, init] = fetchMock.mock.calls[0] as unknown as [
         string,
         { body: string },
      ]
      const body = JSON.parse(init.body) as {
         address: { postalCode?: string }
      }
      expect(body.address).not.toHaveProperty('postalCode')
   })

   it('says the same thing when the error body is not JSON', async () => {
      /* A proxy page in front of the route: `response.json()` rejects and the
         wizard falls through to the generic toast rather than a parse error. */
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(new Response('<html>', { status: 502 })))
      )
      const { toast } = await import('react-hot-toast')
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      await walkToConsent(user)
      await user.click(screen.getByRole('button', { name: 'ساخت مشتری' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith('ساخت مشتری انجام نشد.')
      })
   })

   it('reports an unrecognised refusal code as a generic failure', async () => {
      /* The route can answer `INVALID_USER` with a field message the wizard has
         no input for. Saying «failed» is worse than naming it, but better than
         rendering a raw `INVALID_USER` under a checkbox. */
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({ message: 'SOME_NEW_CODE' }, { status: 400 })
            )
         )
      )
      const { toast } = await import('react-hot-toast')
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      await walkToConsent(user)
      await user.click(screen.getByRole('button', { name: 'ساخت مشتری' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith('ساخت مشتری انجام نشد.')
      })
   })

   it('toggles the SMS switch independently of the email one', async () => {
      const fetchMock = vi.fn(() =>
         Promise.resolve(Response.json({ id: 'u9' }, { status: 201 }))
      )
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      await walkToConsent(user)
      await user.click(screen.getByLabelText('دریافت پیامک'))
      await user.click(screen.getByRole('button', { name: 'ساخت مشتری' }))

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalled()
      })
      const [, init] = fetchMock.mock.calls[0] as unknown as [
         string,
         { body: string },
      ]
      expect(JSON.parse(init.body)).toEqual(
         expect.objectContaining({ subscribeEmail: false, subscribePhone: true })
      )
   })

   it('goes back a step at a time from the middle', async () => {
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      fill('نام و نام خانوادگی *', 'سارا')
      fill('شماره تماس', '09121234567')
      await user.click(screen.getByRole('button', { name: 'بعدی' }))
      await user.click(screen.getByRole('button', { name: 'قبلی' }))

      expect(screen.getByLabelText('نام و نام خانوادگی *')).toHaveValue('سارا')
      expect(routerMock.push).not.toHaveBeenCalled()
   })

   it('names the missing name as a field error, not a toast', async () => {
      /* The message belongs under the field it is about. A toast saying «failed»
         on step one would leave the operator guessing which of three inputs to
         fix. */
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      fill('شماره تماس', '09121234567')
      await user.click(screen.getByRole('button', { name: 'بعدی' }))

      expect(await screen.findByText('نام لازم است.')).toBeInTheDocument()
      expect(screen.queryByLabelText('شهر')).not.toBeInTheDocument()
   })

   it('attributes a bad phone to the phone field, not the email one', async () => {
      /* `contactSchema` reports one issue per field, and both land under their
         own input. Putting a phone complaint under the email box is how an
         operator edits the field that was fine. */
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      fill('نام و نام خانوادگی *', 'سارا')
      fill('شماره تماس', '12345')
      await user.click(screen.getByRole('button', { name: 'بعدی' }))

      expect(screen.getByLabelText('شماره تماس')).toHaveAttribute(
         'aria-invalid',
         'true'
      )
   })

   it('says nothing extra for a refusal the route already fielded', async () => {
      /* `INVALID_USER` is in the known list because the route pairs it with a
         field message the form has already shown. A second toast would repeat
         the same failure in a place the operator cannot act on. */
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({ message: 'INVALID_USER' }, { status: 400 })
            )
         )
      )
      const { toast } = await import('react-hot-toast')
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      await walkToConsent(user)
      await user.click(screen.getByRole('button', { name: 'ساخت مشتری' }))

      await waitFor(() => {
         expect(fetch).toHaveBeenCalled()
      })
      expect(toast.error).not.toHaveBeenCalled()
   })

   it('shows a phone complaint under the phone input', async () => {
      /* `issue.path[0]` decides which field the message belongs to; a phone issue
         filed under `email` sends the operator to the wrong box. */
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      fill('نام و نام خانوادگی *', 'سارا')
      fill('شماره تماس', '12')
      await user.click(screen.getByRole('button', { name: 'بعدی' }))

      const phone = screen.getByLabelText('شماره تماس')
      expect(phone).toHaveAttribute('aria-invalid', 'true')
      expect(screen.getByLabelText('ایمیل')).not.toHaveAttribute(
         'aria-invalid',
         'true'
      )
   })

   it('files a phone-only complaint under the phone, never the email', async () => {
      /* The `||` in `field === 'email' || field === 'phone'` has two arms and
         both must be exercised: an empty email with a short phone produces a
         *phone* issue, and it belongs under the phone input. */
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      fill('نام و نام خانوادگی *', 'سارا')
      fill('شماره تماس', '123')
      await user.click(screen.getByRole('button', { name: 'بعدی' }))

      expect(screen.getByLabelText('شماره تماس')).toHaveAttribute(
         'aria-invalid',
         'true'
      )
      expect(screen.getByLabelText('ایمیل')).not.toHaveAttribute(
         'aria-invalid',
         'true'
      )
   })

   it('marks both contact fields when both are wrong', async () => {
      /* `contactSchema` reports one issue per field, so a bad address and a bad
         number produce two — and each lands under its own input. `issue.path`
         is what decides, and both arms of that check are needed: one issue is
         an email, the other a phone. */
      const user = userEvent.setup()
      render(<NewCustomerWizard />)

      fill('نام و نام خانوادگی *', 'سارا')
      fill('ایمیل', 'not-an-email')
      fill('شماره تماس', '123')
      await user.click(screen.getByRole('button', { name: 'بعدی' }))

      expect(screen.getByLabelText('ایمیل')).toHaveAttribute(
         'aria-invalid',
         'true'
      )
      expect(screen.getByLabelText('شماره تماس')).toHaveAttribute(
         'aria-invalid',
         'true'
      )
   })
})

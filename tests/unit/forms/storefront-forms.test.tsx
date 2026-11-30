import { AddressForm } from '@/app/(store)/(routes)/profile/addresses/[addressId]/components/address-form'
import { UserForm } from '@/app/(store)/(routes)/profile/edit/components/user-form'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { present } from '../support/assert'
import { routerMock } from '../support/navigation'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return {
      ...actual,
      ...navigation,
      useParams: () => ({ addressId: 'ad1', orderId: 'ord1' }),
   }
})

vi.mock('react-hot-toast', () => ({
   toast: Object.assign(vi.fn(), {
      success: vi.fn(),
      error: vi.fn(),
   }),
}))

const user = () => userEvent.setup()

beforeEach(() => {
   vi.unstubAllGlobals()
})

describe('profile UserForm', () => {
   it('prefills from the profile and submits', async () => {
      const fetchMock = vi.fn((_url: string, _init?: RequestInit) =>
         Promise.resolve(new Response('{}', { status: 200 }))
      )
      vi.stubGlobal('fetch', fetchMock)
      const { toast } = await import('react-hot-toast')

      render(
         <UserForm
            initialData={
               { name: 'Ada', email: 'a@b.co', phone: '0912' } as never
            }
         />
      )

      expect(screen.getByDisplayValue('Ada')).toBeInTheDocument()

      await user().click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalled()
      })
      expect(fetchMock.mock.calls[0][0]).toBe('/api/profile')
      expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'PATCH' })
      expect(routerMock.refresh).toHaveBeenCalled()
      expect(toast.success).toHaveBeenCalledWith(
         'اطلاعات کاربری به‌روزرسانی شد.'
      )
   })

   it('reports a non-OK response from /api/profile with an error toast', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(new Response('{}', { status: 400 })))
      )
      const { toast } = await import('react-hot-toast')

      render(
         <UserForm
            initialData={
               { name: 'Ada', email: 'a@b.co', phone: '0912' } as never
            }
         />
      )

      await user().click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'خطایی رخ داد. دوباره تلاش کنید.'
         )
      })
   })

   it('starts from placeholders without a profile', () => {
      render(<UserForm initialData={null} />)

      expect(screen.getAllByDisplayValue('---').length).toBe(3)
   })

   it('leaves the fields blank when the stored row has nulls', () => {
      /* Prisma allows all three to be null; the form must not render "null". */
      render(
         <UserForm
            initialData={
               { name: null, email: null, phone: null } as never
            }
         />
      )

      expect(screen.queryByDisplayValue('null')).not.toBeInTheDocument()
      expect(screen.getAllByDisplayValue('')).toHaveLength(3)
   })

   it('shows validation messages instead of submitting an empty name', async () => {
      const fetchMock = vi.fn(() => Promise.resolve(new Response('{}')))
      vi.stubGlobal('fetch', fetchMock)

      render(
         <UserForm
            initialData={{ name: '', email: 'a@b.co', phone: '1' } as never}
         />
      )

      await user().click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

      await act(() => {
         fireEvent.submit(
            present(
               screen
                  .getByRole('button', { name: 'ذخیره تغییرات' })
                  .closest('form')
            )
         )
         return Promise.resolve()
      })

      await waitFor(() => {
         expect(fetchMock).not.toHaveBeenCalled()
      })
      expect(
         screen.getByRole('button', { name: 'ذخیره تغییرات' })
      ).toBeInTheDocument()
   })

   it('reports a failed request with a toast', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => {
            return Promise.reject(new Error('offline'))
         })
      )
      const { toast } = await import('react-hot-toast')

      render(
         <UserForm
            initialData={
               { name: 'Ada', email: 'a@b.co', phone: '0912' } as never
            }
         />
      )

      await user().click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'خطایی رخ داد. دوباره تلاش کنید.'
         )
      })
   })
})

describe('profile AddressForm', () => {
   it('creates a new address', async () => {
      const fetchMock = vi.fn(() => Promise.resolve(new Response('{}')))
      vi.stubGlobal('fetch', fetchMock)
      const { toast } = await import('react-hot-toast')

      render(<AddressForm initialData={null} />)

      expect(screen.getByText('افزودن نشانی')).toBeInTheDocument()

      await user().type(screen.getByPlaceholderText('تهران'), 'Shiraz')
      await user().type(
         screen.getByPlaceholderText('۰۹۱۲۳۴۵۶۷۸۹'),
         '09120000000'
      )
      await user().type(screen.getByPlaceholderText('۱۲۳۴۵۶۷۸۹۰'), '1234567890')
      await user().type(
         screen.getByPlaceholderText('خیابان، کوچه، پلاک، واحد'),
         'خیابان ولیعصر، پلاک ۱۲'
      )

      await user().click(screen.getByRole('button', { name: 'ثبت نشانی' }))

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalled()
      })
      expect(fetchMock).toHaveBeenCalledWith(
         '/api/addresses',
         expect.objectContaining({ method: 'POST' })
      )
      expect(routerMock.push).toHaveBeenCalledWith('/profile/addresses')
      expect(toast.success).toHaveBeenCalledWith('نشانی ثبت شد.')
   })

   it('edits an existing address and deletes it after confirmation', async () => {
      const fetchMock = vi.fn(() => Promise.resolve(new Response('{}')))
      vi.stubGlobal('fetch', fetchMock)
      const { toast } = await import('react-hot-toast')

      render(
         <AddressForm
            initialData={{
               id: 'ad1',
               city: 'تهران',
               address: 'خیابان ولیعصر، پلاک ۱۲',
               phone: '09121234567',
               postalCode: '1234567890',
            }}
         />
      )

      expect(screen.getByText('ویرایش نشانی')).toBeInTheDocument()

      await user().click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))
      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith('نشانی به‌روزرسانی شد.')
      })
      /* An edit is a PATCH on the singular resource, not another POST. */
      expect(fetchMock).toHaveBeenCalledWith(
         '/api/addresses/ad1',
         expect.objectContaining({ method: 'PATCH' })
      )

      /* The delete affordance is the icon-only destructive button. */
      const trash = present(
         screen
            .getAllByRole('button')
            .find((button) => button.className.includes('destructive'))
      )
      await user().click(trash)

      await waitFor(async () =>
         expect(
            await screen.findByRole('button', { name: 'تأیید و ادامه' })
         ).toBeInTheDocument()
      )
      await user().click(screen.getByRole('button', { name: 'تأیید و ادامه' }))

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledWith(
            '/api/addresses/ad1',
            expect.objectContaining({ method: 'DELETE' })
         )
      })
      expect(routerMock.push).toHaveBeenCalledWith('/profile/addresses')
   })

   it('reports a failed delete', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => {
            return Promise.reject(new Error('offline'))
         })
      )
      const { toast } = await import('react-hot-toast')

      render(
         <AddressForm
            initialData={{
               id: 'ad1',
               city: 'T',
               address: 'A',
               phone: '1',
               postalCode: '2',
            }}
         />
      )

      const trash = present(
         screen
            .getAllByRole('button')
            .find((button) => button.className.includes('destructive'))
      )
      await user().click(trash)
      await waitFor(async () =>
         expect(
            await screen.findByRole('button', { name: 'تأیید و ادامه' })
         ).toBeInTheDocument()
      )
      await user().click(screen.getByRole('button', { name: 'تأیید و ادامه' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            expect.stringMatching(/حذف این نشانی/)
         )
      })
   })

   it('reports a refused delete with the address-specific message', async () => {
      /* `DELETE` answers 404 for an address the caller no longer owns; the
         dialog must stay closed with an explanation, not a success toast. */
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(new Response('', { status: 404 })))
      )
      const { toast } = await import('react-hot-toast')

      render(
         <AddressForm
            initialData={{
               id: 'ad1',
               city: 'T',
               address: 'A',
               phone: '1',
               postalCode: '2',
            }}
         />
      )

      const trash = present(
         screen
            .getAllByRole('button')
            .find((button) => button.className.includes('destructive'))
      )
      await user().click(trash)
      await user().click(
         await screen.findByRole('button', { name: 'تأیید و ادامه' })
      )

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'امکان حذف این نشانی در حال حاضر وجود ندارد.'
         )
      })
      expect(routerMock.push).not.toHaveBeenCalledWith('/profile/addresses')
   })

   it('reports a rejected save and does not navigate away', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn((_url: string, init?: RequestInit) =>
            Promise.resolve(
               new Response('', {
                  status: init?.method === 'PATCH' ? 400 : 200,
               })
            )
         )
      )
      const { toast } = await import('react-hot-toast')

      render(
         <AddressForm
            initialData={{
               id: 'ad1',
               city: 'تهران',
               address: 'خیابان ولیعصر، پلاک ۱۲',
               phone: '09121234567',
               postalCode: '1234567890',
            }}
         />
      )

      await user().click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            expect.stringContaining('خطا')
         )
      })
      expect(routerMock.push).not.toHaveBeenCalled()
   })
})

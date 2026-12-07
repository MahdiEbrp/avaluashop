import EditProfilePage from '@/app/(store)/(routes)/profile/edit/page'
import AdminImageUpload from '@/components/admin/ui/image-upload'
import { act, render, screen, waitFor } from '@testing-library/react'

import { setCookie } from '../support/cookies'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation, usePathname: () => '/profile/edit' }
})

afterEach(() => {
   vi.unstubAllGlobals()
   setCookie('logged-in=; expires=Thu, 01 Jan 1970 00:00:00 GMT')
})

describe('profile edit page loader', () => {
   it('logs a refused profile read', async () => {
      setCookie('logged-in=true')
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
         /* noop */
      })
      vi.stubGlobal(
         'fetch',
         vi.fn(() => {
            return Promise.reject(new Error('offline'))
         })
      )

      render(<EditProfilePage />)

      await waitFor(() => {
         expect(errorSpy).toHaveBeenCalled()
      })
      errorSpy.mockRestore()
   })

   it('renders the edit card once the profile arrives', async () => {
      setCookie('logged-in=true')
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({
                  id: 'u1',
                  name: 'Ada',
                  phone: '0912',
                  email: 'a@b.co',
               })
            )
         )
      )

      render(<EditProfilePage />)

      expect(
         await screen.findByRole('button', { name: /ذخیره تغییرات/i })
      ).toBeInTheDocument()
   })
})


describe('profile pages for a signed-out visitor', () => {
   it('never fetches the order list', async () => {
      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)

      const { default: ProfileOrdersPage } =
         await import('@/app/(store)/(routes)/profile/orders/page')
      render(<ProfileOrdersPage />)

      expect(fetchMock).not.toHaveBeenCalled()
   })

   it('never fetches a single order', async () => {
      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)

      const { default: ProfileOrderPage } =
         await import('@/app/(store)/(routes)/profile/orders/[orderId]/page')
      await act(() => {
         render(
            <ProfileOrderPage params={Promise.resolve({ orderId: 'o1' })} />
         )
         return Promise.resolve()
      })

      expect(fetchMock).not.toHaveBeenCalled()
   })
})


describe('image upload without a secure url', () => {
   it('leaves the field alone when the widget reports no url', async () => {
      const { widgetState } = await import('../../stubs/next-cloudinary')
      const onChange = vi.fn()

      render(
         <AdminImageUpload
            disabled={false}
            value={[]}
            onChange={onChange}
            onRemove={vi.fn()}
         />
      )

      await waitFor(() =>
         expect(
            screen.getByRole('button', { name: /بارگذاری تصویر/i })
         ).toBeInTheDocument()
      )

      act(() => {
         widgetState.onSuccess?.({ info: {} })
      })
      act(() => {
         widgetState.onSuccess?.()
      })

      expect(onChange).not.toHaveBeenCalled()
   })
})

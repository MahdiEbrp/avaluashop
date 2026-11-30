import { ProductForm } from '@/app/admin/(dashboard)/products/[productId]/components/product-form'
import { UserForm as AdminUserForm } from '@/app/admin/(dashboard)/users/[userId]/components/user-form'
import { toast, useToast } from '@/components/ui/use-toast'
import { UserContextProvider, useUserContext } from '@/state/User'
import {
   act,
   render,
   renderHook,
   screen,
   waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { widgetState } from '../../stubs/next-cloudinary'
import { last, present } from '../support/assert'
import { setCookie } from '../support/cookies'
import { rejectWith } from '../support/http'
import { noop } from '../support/noop'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return {
      ...actual,
      ...navigation,
      useParams: () => ({ productId: 'p1', userId: 'u1' }),
      usePathname: () => '/admin/products',
   }
})

vi.mock('react-hot-toast', () => ({
   toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

const user = () => userEvent.setup({ pointerEventsCheck: 0 })

describe('admin product form image list', () => {
   it('appends an upload and removes it again', async () => {
      render(
         <ProductForm
            categories={[{ id: 'c1', title: 'Shoes' }] as never}
            brands={[] as never}
            initialData={null}
         />
      )

      act(() => {
         widgetState.onSuccess?.({
            info: {
               secure_url:
                  'https://res.cloudinary.com/demo/image/upload/v1/first.png',
            },
         })
      })

      /* One thumbnail now exists: its trash button removes that very URL. */
      await waitFor(() => {
         expect(
            screen
               .getAllByRole('button')
               .filter((b) => b.className.includes('destructive'))
         ).toHaveLength(1)
      })

      act(() => {
         widgetState.onSuccess?.({
            info: {
               secure_url:
                  'https://res.cloudinary.com/demo/image/upload/v1/second.png',
            },
         })
      })

      await waitFor(() => {
         expect(
            screen
               .getAllByRole('button')
               .filter((b) => b.className.includes('destructive'))
         ).toHaveLength(2)
      })
   })

   it('reports a failed delete with the generic message', async () => {
      const { toast: hot } = await import('react-hot-toast')
      vi.stubGlobal(
         'fetch',
         vi.fn(() => {
            return Promise.reject(new Error('nope'))
         })
      )

      render(
         <ProductForm
            categories={[{ id: 'c1', title: 'Shoes' }] as never}
            brands={[] as never}
            initialData={
               {
                  id: 'p1',
                  title: 'Shoe',
                  description: 'Blue',
                  price: 100,
                  discount: 0,
                  images: ['https://cdn/a.png'],
                  isFeatured: false,
                  isAvailable: true,
                  brandId: 'b1',
                  categories: [{ id: 'c1' }],
               } as never
            }
         />
      )

      const destructive = present(
         screen
            .getAllByRole('button')
            .find((button) => button.className.includes('destructive'))
      )
      await user().click(destructive)
      await user().click(
         await screen.findByRole('button', { name: 'تأیید و ادامه' })
      )

      await waitFor(() => {
         expect(hot.error).toHaveBeenCalledWith(
            'خطایی رخ داد. دوباره تلاش کنید.'
         )
      })
      vi.unstubAllGlobals()
   })

   it('reports a rejected save with the generic message', async () => {
      const { toast: hot } = await import('react-hot-toast')
      vi.stubGlobal(
         'fetch',
         vi.fn(() => {
            return Promise.reject(new Error('nope'))
         })
      )

      render(
         <ProductForm
            categories={[{ id: 'c1', title: 'Shoes' }] as never}
            brands={[{ id: 'b1', title: 'Nike' }] as never}
            initialData={null}
         />
      )

      /* price, stock, category and brand are required before the submit handler runs */
      await user().type(screen.getByPlaceholderText('عنوان محصول'), 'Shoe')
      await user().type(screen.getByPlaceholderText('۲۵۰۰۰۰'), '100')

      const stock = screen.getByPlaceholderText('۱۰')
      await user().clear(stock)
      await user().type(stock, '5')

      await user().click(screen.getAllByRole('combobox')[0])
      const findAllByTextResult = await screen.findAllByText('Shoes')
      await user().click(last(findAllByTextResult))
      await user().click(screen.getAllByRole('combobox')[1])
      const findAllByTextResult2 = await screen.findAllByText('Nike')
      await user().click(last(findAllByTextResult2))

      await user().click(screen.getByRole('button', { name: 'ایجاد محصول' }))

      await waitFor(() => {
         expect(hot.error).toHaveBeenCalledWith(
            'خطایی رخ داد. دوباره تلاش کنید.'
         )
      })
      vi.unstubAllGlobals()
   })
})

describe('admin user form error normalisation', () => {
   it('surfaces a non-Error rejection as the generic message', async () => {
      const { toast: hot } = await import('react-hot-toast')
      vi.stubGlobal(
         'fetch',
         vi.fn(() => {
            return rejectWith('offline')
         })
      )

      render(
         <AdminUserForm
            initialData={
               {
                  id: 'u1',
                  name: 'Ada',
                  email: 'a@b.co',
                  phone: '0912',
                  isBanned: false,
               } as never
            }
         />
      )

      await user().click(screen.getByRole('button', { name: /ذخیره تغییرات/i }))

      await waitFor(() => {
         expect(hot.error).toHaveBeenCalledWith(
            'خطایی رخ داد. دوباره تلاش کنید.'
         )
      })
      vi.unstubAllGlobals()
   })
})

describe('user context refresh adapter', () => {
   it('refreshUser kicks off a fetch without being awaited', async () => {
      setCookie('logged-in=true')
      const fetchMock = vi.fn(() =>
         Promise.resolve(Response.json({ id: 'u1', name: 'Ada' }))
      )
      vi.stubGlobal('fetch', fetchMock)

      const { result } = renderHook(() => useUserContext(), {
         wrapper: UserContextProvider,
      })

      await waitFor(() => {
         expect(result.current.user).not.toBeNull()
      })

      await act(() => {
         result.current.refreshUser()
         return Promise.resolve()
      })

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledTimes(2)
      })
      vi.unstubAllGlobals()
      setCookie('logged-in=; expires=Thu, 01 Jan 1970 00:00:00 GMT')
   })

   it('is a guest without a session cookie so no fetch happens', () => {
      setCookie('logged-in=; expires=Thu, 01 Jan 1970 00:00:00 GMT')
      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)

      const { result } = renderHook(() => useUserContext(), {
         wrapper: UserContextProvider,
      })

      expect(result.current.user).toBeNull()
      expect(result.current.loading).toBe(false)
      expect(fetchMock).not.toHaveBeenCalled()
      vi.unstubAllGlobals()
      return Promise.resolve()
   })
})

describe('toast retention timer', () => {
   it('drops a closed toast from the store after the delay', async () => {
      const { result } = renderHook(() => useToast())

      act(() => {
         toast({ title: 'expiring' })
      })

      await waitFor(() => {
         expect(result.current.toasts.length).toBe(1)
      })

      const entry = result.current.toasts[0]

      /* Closing schedules REMOVE_TOAST; the removal runs on the retention
         timer, which is one million milliseconds out. */
      vi.useFakeTimers()
      act(() => {
         entry.onOpenChange?.(false)
         vi.advanceTimersByTime(1_000_001)
      })
      vi.useRealTimers()

      await waitFor(() => {
         expect(result.current.toasts.length).toBe(0)
      })
   })
})

describe('user context refreshUser guards', () => {
   it('does nothing for a guest', async () => {
      setCookie('logged-in=; expires=Thu, 01 Jan 1970 00:00:00 GMT')
      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)

      const { result } = renderHook(() => useUserContext(), {
         wrapper: UserContextProvider,
      })

      await act(() => {
         result.current.refreshUser()
         return Promise.resolve()
      })

      expect(fetchMock).not.toHaveBeenCalled()
      vi.unstubAllGlobals()
   })

   it('logs a failure from the manual refresh path', async () => {
      setCookie('logged-in=true')
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
         /* noop */
      })
      const fetchMock = vi
         .fn()
         .mockResolvedValueOnce(Response.json({ id: 'u1', name: 'Ada' }))
         .mockRejectedValueOnce(new Error('offline'))
      vi.stubGlobal('fetch', fetchMock)

      const { result } = renderHook(() => useUserContext(), {
         wrapper: UserContextProvider,
      })

      await waitFor(() => {
         expect(result.current.user).not.toBeNull()
      })

      await act(() => {
         result.current.refreshUser()
         return Promise.resolve()
      })

      await waitFor(() => {
         expect(errorSpy).toHaveBeenCalled()
      })
      vi.unstubAllGlobals()
      setCookie('logged-in=; expires=Thu, 01 Jan 1970 00:00:00 GMT')
      errorSpy.mockRestore()
   })
})

describe('user context cancellation', () => {
   it('ignores a profile response that lands after unmount', async () => {
      setCookie('logged-in=true')
      let release: (value: Response) => void = noop
      const pending = new Promise<Response>((resolve) => {
         release = resolve
      })
      vi.stubGlobal(
         'fetch',
         vi.fn(() => pending)
      )

      const { result, unmount } = renderHook(() => useUserContext(), {
         wrapper: UserContextProvider,
      })

      unmount()

      /* The in-flight response resolves after the effect cleaned up. */
      release(Response.json({ id: 'u1', name: 'Late' }))
      await act(async () => {
         await Promise.resolve()
      })

      expect(result.current.user).toBeNull()
      vi.unstubAllGlobals()
      setCookie('logged-in=; expires=Thu, 01 Jan 1970 00:00:00 GMT')
   })
})

describe('user context with an empty profile payload', () => {
   it('keeps the user null when the API answers null', async () => {
      setCookie('logged-in=true')
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(Response.json(null)))
      )

      const { result } = renderHook(() => useUserContext(), {
         wrapper: UserContextProvider,
      })

      await waitFor(() => {
         expect(globalThis.fetch).toHaveBeenCalled()
      })

      await act(() => {
         result.current.refreshUser()
         return Promise.resolve()
      })

      expect(result.current.user).toBeNull()
      vi.unstubAllGlobals()
      setCookie('logged-in=; expires=Thu, 01 Jan 1970 00:00:00 GMT')
   })
})

describe('user context mount failure', () => {
   it('logs a rejected profile fetch', async () => {
      setCookie('logged-in=true')
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
         /* noop */
      })
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))

      const { result } = renderHook(() => useUserContext(), {
         wrapper: UserContextProvider,
      })

      await waitFor(() => {
         expect(errorSpy).toHaveBeenCalled()
      })
      expect(result.current.user).toBeNull()

      vi.unstubAllGlobals()
      setCookie('logged-in=; expires=Thu, 01 Jan 1970 00:00:00 GMT')
      errorSpy.mockRestore()
   })
})

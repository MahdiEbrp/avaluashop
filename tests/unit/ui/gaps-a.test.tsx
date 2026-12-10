import { Item } from '@/app/(store)/(routes)/cart/components/item'
import { ProductForm } from '@/app/admin/(dashboard)/products/[productId]/components/product-form'
import AdminImageUpload from '@/components/admin/ui/image-upload'
import StoreImageUpload from '@/components/native/image-upload'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { widgetState } from '../../stubs/next-cloudinary'
import { last } from '../support/assert'
import { routerMock } from '../support/navigation'
import { noop } from '../support/noop'

const searchParams = new URLSearchParams()
const authState = { authenticated: false }
const cartValue = { cart: undefined as never, dispatchCart: vi.fn() }

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return {
      ...actual,
      ...navigation,
      useSearchParams: () => searchParams,
      usePathname: () => '/admin/orders',
      useParams: () => ({ productId: 'p1' }),
   }
})

vi.mock('@/hooks/useAuthentication', () => ({
   useAuthenticated: () => ({ authenticated: authState.authenticated }),
}))

vi.mock('@/state/Cart', () => ({
   useCartContext: () => cartValue,
   CartContextProvider: ({ children }: never) => children,
}))

vi.mock('react-hot-toast', () => ({
   toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

const user = () => userEvent.setup({ pointerEventsCheck: 0 })

const product = {
   id: 'p1',
   title: 'Shoe',
   description: 'Blue',
   price: 100,
   discount: 10,
   images: ['/a.png'],
   isAvailable: true,
   categories: [{ id: 'c1', title: 'Shoes' }],
   brand: { id: 'b1', title: 'Acme' },
}

beforeEach(() => {
   authState.authenticated = false
   cartValue.cart = undefined as never
   cartValue.dispatchCart.mockClear()
   routerMock.replace.mockClear()
   for (const key of new Set(searchParams.keys())) searchParams.delete(key)
})

describe('authenticated cart mutations', () => {
   it('posts the increment for a signed-in cart line', async () => {
      authState.authenticated = true
      cartValue.cart = {
         items: [{ productId: 'p1', product, count: 1 }],
      } as never
      const fetchMock = vi.fn(() =>
         Promise.resolve(Response.json({ items: [] }))
      )
      vi.stubGlobal('fetch', fetchMock)

      render(<Item cartItem={{ productId: 'p1', product, count: 1 }} />)

      await act(() => {
         fireEvent.click(last(screen.getAllByRole('button')))
         return Promise.resolve()
      })

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledWith(
            '/api/cart',
            expect.objectContaining({
               body: JSON.stringify({ productId: 'p1', count: 2, variantId: null }),
            })
         )
      })
      expect(cartValue.dispatchCart).toHaveBeenCalled()
      vi.unstubAllGlobals()
   })

   it('posts the decrement for a signed-in cart line', async () => {
      authState.authenticated = true
      cartValue.cart = {
         items: [{ productId: 'p1', product, count: 2 }],
      } as never
      const fetchMock = vi.fn(() =>
         Promise.resolve(Response.json({ items: [] }))
      )
      vi.stubGlobal('fetch', fetchMock)

      render(<Item cartItem={{ productId: 'p1', product, count: 2 }} />)

      await act(() => {
         fireEvent.click(screen.getAllByRole('button')[0])
         return Promise.resolve()
      })

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledWith(
            '/api/cart',
            expect.objectContaining({
               body: JSON.stringify({ productId: 'p1', count: 1, variantId: null }),
            })
         )
      })
      vi.unstubAllGlobals()
   })

   it('hides the quantity stepper behind a spinner while a guest add is in flight', async () => {
      cartValue.cart = { items: [] } as never
      let release: (value: Response) => void = noop
      const pending = new Promise<Response>((resolve) => {
         release = resolve
      })
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(pending))
      )

      render(<Item cartItem={{ productId: 'p1', product, count: 0 }} />)

      /* The "+ افزودن" control is replaced by a disabled spinner button for the
         duration of the product lookup. */
      await act(() => {
         fireEvent.click(
            screen.getByRole('button', { name: /افزودن به سبد خرید/i })
         )
         return Promise.resolve()
      })

      expect(screen.getByRole('button')).toBeDisabled()

      await act(async () => {
         release(Response.json(product))
         await pending
      })
      vi.unstubAllGlobals()
   })

   it('removes a guest line whose product is no longer in the stored cart', async () => {
      /* The stored cart has no matching entry, so the guarded splice must not
         run — but the dispatch still happens. */
      cartValue.cart = {
         items: [{ productId: 'p1', product, count: 1 }],
      } as never
      localStorage.setItem(
         'Cart',
         JSON.stringify({ items: [{ productId: 'other', product, count: 3 }] })
      )

      render(<Item cartItem={{ productId: 'p1', product, count: 1 }} />)

      await act(() => {
         fireEvent.click(screen.getByRole('button', { name: 'کاهش تعداد' }))
         return Promise.resolve()
      })

      expect(cartValue.dispatchCart).toHaveBeenCalled()
      const dispatched = last(cartValue.dispatchCart.mock.calls)[0]
      expect(dispatched.items).toHaveLength(1)
      expect(dispatched.items[0].productId).toBe('other')
   })

   it('logs a failed authenticated add', async () => {
      authState.authenticated = true
      cartValue.cart = { items: [] } as never
      vi.stubGlobal(
         'fetch',
         vi.fn(() => {
            return Promise.reject(new Error('offline'))
         })
      )
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
         /* noop */
      })

      render(<Item cartItem={{ productId: 'p1', product, count: 0 }} />)
      await act(() => {
         fireEvent.click(
            screen.getByRole('button', { name: /افزودن به سبد خرید/i })
         )
         return Promise.resolve()
      })

      await waitFor(() => {
         expect(errorSpy).toHaveBeenCalled()
      })
      vi.unstubAllGlobals()
      errorSpy.mockRestore()
   })
})


describe('product form image field', () => {
   const categories = [{ id: 'c1', title: 'Shoes' }]

   /**
    * Render a complete product, walk the wizard to review, then open the step
    * whose review row is at `editIndex`.
    *
    * Forward pills are gated as of the two-column wizard, so a test can no
    * longer click «تصاویر» on a blank form; the review rows are the wizard's
    * own way back into a step.
    */
   const openStepViaReview = async (editIndex: number) => {
      render(
         <ProductForm
            categories={categories as never}
            brands={[{ id: 'b1', title: 'Acme' }] as never}
            initialData={
               {
                  id: 'p1',
                  title: 'Shoe',
                  description: 'Blue',
                  price: 100,
                  discount: 0,
                  stock: 3,
                  images: [],
                  categories: [{ id: 'c1', title: 'Shoes' }],
                  brandId: 'b1',
                  isAvailable: true,
                  isFeatured: false,
               } as never
            }
         />
      )

      const labels = [
         'تصاویر',
         'قیمت و موجودی',
         'دسته‌بندی و نمایش',
         'مشخصات محصول',
         'تنوع‌ها',
         'بازبینی و انتشار',
      ]

      for (const label of labels) {
         await user().click(screen.getByRole('button', { name: /^بعدی: / }))
         await waitFor(() => {
            expect(
               screen.getByRole('button', { name: label })
            ).toHaveAttribute('aria-current', 'step')
         })
      }

      await user().click(
         screen.getAllByRole('button', { name: 'ویرایش' })[editIndex]
      )
   }

   it('appends an uploaded image and removes it', async () => {
      await openStepViaReview(1)

      act(() => {
         widgetState.onSuccess?.({
            info: {
               secure_url:
                  'https://res.cloudinary.com/demo/image/upload/v1/new.png',
            },
         })
      })

      const remove = await screen.findByRole('button', { name: 'حذف تصویر' })
      fireEvent.click(remove)

      expect(
         screen.getByRole('heading', { name: 'ویرایش محصول' })
      ).toBeInTheDocument()
   })

   it('toggles the featured and fast-delivery switches', async () => {
      await openStepViaReview(2)

      /* Pricing step holds the merchandising checkboxes. */

      const featured = screen.getByRole('checkbox', { name: 'محصول ویژه' })
      const fastDelivery = screen.getByRole('checkbox', { name: 'ارسال سریع' })
      await user().click(featured)
      await user().click(fastDelivery)

      expect(featured).toHaveAttribute('data-state', 'checked')
      expect(fastDelivery).toHaveAttribute('data-state', 'checked')
   })
})

describe('image upload chrome', () => {
   it('disables the admin upload button while saving', () => {
      render(
         <AdminImageUpload
            disabled
            value={[]}
            onChange={vi.fn()}
            onRemove={vi.fn()}
         />
      )

      expect(
         screen.getByRole('button', { name: /بارگذاری تصویر/i })
      ).toBeDisabled()
   })

   it('removes a storefront image', () => {
      const onRemove = vi.fn()

      render(
         <StoreImageUpload
            value={['https://cdn/a.png']}
            onChange={vi.fn()}
            onRemove={onRemove}
         />
      )

      fireEvent.click(screen.getAllByRole('button')[0])

      expect(onRemove).toHaveBeenCalledWith('https://cdn/a.png')
   })
})

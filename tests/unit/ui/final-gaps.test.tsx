import { Item } from '@/app/(store)/(routes)/cart/components/item'
import { AddressForm } from '@/app/(store)/(routes)/profile/addresses/[addressId]/components/address-form'
import { UserCombobox } from '@/app/(store)/(routes)/profile/components/switcher'
import { OrdersTable } from '@/app/(store)/(routes)/profile/orders/components/table'
import { BannerForm } from '@/app/admin/(dashboard)/banners/[bannerId]/components/banner-form'
import { BrandForm } from '@/app/admin/(dashboard)/brands/[brandId]/components/brand-form'
import { CategoryForm } from '@/app/admin/(dashboard)/categories/[categoryId]/components/category-form'
import { ProductForm } from '@/app/admin/(dashboard)/products/[productId]/components/product-form'
import { UserForm as AdminUserForm } from '@/app/admin/(dashboard)/users/[userId]/components/user-form'
import { LogoutButton } from '@/components/admin/logout-button'
import { Modal } from '@/components/native/modal'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { widgetState } from '../../stubs/next-cloudinary'
import { last, present } from '../support/assert'
import { routerMock } from '../support/navigation'
import { noop } from '../support/noop'

const searchParams = new URLSearchParams()
const authState = { authenticated: false }
const cartValue = {
   cart: undefined as never,
   dispatchCart: vi.fn(),
   loading: false,
}

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return {
      ...actual,
      ...navigation,
      useSearchParams: () => searchParams,
      useParams: () => ({ addressId: 'ad1', orderId: 'o1', productId: 'p1' }),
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
   routerMock.push.mockClear()
   for (const key of new Set(searchParams.keys())) searchParams.delete(key)
})

describe('guest cart line APIs', () => {
   it('adds a brand-new line through the product endpoint', async () => {
      const fetchMock = vi.fn((_url: string, _init?: RequestInit) =>
         Promise.resolve(Response.json(product))
      )
      vi.stubGlobal('fetch', fetchMock)

      render(<Item cartItem={{ productId: 'p1', product, count: 0 }} />)

      await act(() => {
         fireEvent.click(
            screen.getByRole('button', { name: /افزودن به سبد خرید/i })
         )
         return Promise.resolve()
      })

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledWith(
            '/api/product',
            expect.objectContaining({ method: 'POST' })
         )
      })
      expect(last(cartValue.dispatchCart.mock.calls)[0].items[0]).toMatchObject(
         {
            productId: 'p1',
            count: 1,
         }
      )
      vi.unstubAllGlobals()
   })

   it('swallows a failing product lookup', async () => {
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

   it('renders a stored line whose product payload is gone', () => {
      /* A cart persisted before the redesign may carry only the id, so every
         product field falls back gracefully. */
      render(<Item cartItem={{ productId: 'p1', count: 1 }} />)

      expect(screen.getAllByAltText('تصویر محصول').length).toBeGreaterThan(0)
      expect(screen.queryByText('Blue')).not.toBeInTheDocument()
   })

   it('removes the last unit from a guest cart', async () => {
      cartValue.cart = {
         items: [{ productId: 'p1', product, count: 1 }],
      } as never
      localStorage.setItem(
         'Cart',
         JSON.stringify({ items: [{ productId: 'p1', product, count: 1 }] })
      )

      render(<Item cartItem={{ productId: 'p1', product, count: 1 }} />)

      await act(() => {
         fireEvent.click(screen.getAllByRole('button')[0])
         return Promise.resolve()
      })

      expect(last(cartValue.dispatchCart.mock.calls)[0].items).toHaveLength(0)
   })

   it('increments from the quantity controls', async () => {
      cartValue.cart = {
         items: [{ productId: 'p1', product, count: 1 }],
      } as never
      localStorage.setItem(
         'Cart',
         JSON.stringify({ items: [{ productId: 'p1', product, count: 1 }] })
      )

      render(<Item cartItem={{ productId: 'p1', product, count: 1 }} />)

      await act(() => {
         fireEvent.click(last(screen.getAllByRole('button')))
         return Promise.resolve()
      })

      expect(last(cartValue.dispatchCart.mock.calls)[0].items[0].count).toBe(2)
   })

   it('falls back to the plain price when there is no discount', () => {
      render(
         <Item
            cartItem={{
               productId: 'p9',
               product: { ...product, discount: 0 },
               count: 1,
            }}
         />
      )

      expect(screen.getByText('۱۰۰ تومان')).toBeInTheDocument()
   })
})




describe('admin forms request failures', () => {
   it('banner create failure is reported', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => {
            return Promise.reject(new Error('x'))
         })
      )
      const { toast } = await import('react-hot-toast')

      render(<BannerForm initialData={null} />)
      widgetStateSuccess()
      await user().type(screen.getByPlaceholderText('عنوان بنر'), 'Sale')
      await user().click(screen.getByRole('button', { name: 'ایجاد بنر' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalled()
      })
      vi.unstubAllGlobals()
   })

   it('brand create failure is reported', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => {
            return Promise.reject(new Error('x'))
         })
      )
      const { toast } = await import('react-hot-toast')

      render(<BrandForm initialData={null} />)
      await user().type(screen.getByPlaceholderText('نام برند'), 'Acme')
      await user().type(screen.getByPlaceholderText('توضیحات برند'), 'Shoes')
      await user().type(
         screen.getByPlaceholderText('https://example.com/logo.png'),
         'https://x/l.png'
      )
      await user().click(screen.getByRole('button', { name: 'ایجاد برند' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalled()
      })
      vi.unstubAllGlobals()
   })

   it('category delete failure mentions products', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => {
            return Promise.reject(new Error('x'))
         })
      )
      const { toast } = await import('react-hot-toast')

      render(
         <CategoryForm
            initialData={
               { id: 'c1', title: 'Shoes', description: 'b1' } as never
            }
         />
      )

      const destructive = present(
         screen
            .getAllByRole('button')
            .find((button) => button.className.includes('destructive'))
      )
      await user().click(destructive)
      await waitFor(() =>
         expect(
            screen.getByRole('button', { name: 'تأیید و ادامه' })
         ).toBeInTheDocument()
      )
      await user().click(screen.getByRole('button', { name: 'تأیید و ادامه' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'ابتدا مطمئن شوید هیچ محصولی در این دسته‌بندی قرار ندارد.'
         )
      })
      vi.unstubAllGlobals()
   })

   it('product delete failure is reported', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => {
            return Promise.reject(new Error('x'))
         })
      )
      const { toast } = await import('react-hot-toast')

      render(
         <ProductForm
            categories={[{ id: 'c1', title: 'Shoes' }] as never}
            brands={[] as never}
            initialData={
               {
                  id: 'p1',
                  title: 'Runner',
                  description: 'Fast',
                  price: 20,
                  discount: 0,
                  stock: 3,
                  images: [],
                  categories: [{ id: 'c1', title: 'Shoes' }],
                  categoryId: 'c1',
                  brandId: null,
                  isAvailable: true,
                  isFeatured: false,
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
      await waitFor(() =>
         expect(
            screen.getByRole('button', { name: 'تأیید و ادامه' })
         ).toBeInTheDocument()
      )
      await user().click(screen.getByRole('button', { name: 'تأیید و ادامه' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'خطایی رخ داد. دوباره تلاش کنید.'
         )
      })
      vi.unstubAllGlobals()
   })

   it('admin user form falls back to a generic message', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn((_url: string, _init?: RequestInit) =>
            Promise.resolve(new Response('not json', { status: 503 }))
         )
      )
      const { toast } = await import('react-hot-toast')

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
      await user().click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith('503')
      })
      vi.unstubAllGlobals()
   })
})

describe('address form create failure', () => {
   it('reports a failed create', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => {
            return Promise.reject(new Error('x'))
         })
      )
      const { toast } = await import('react-hot-toast')

      render(<AddressForm initialData={null} />)

      await user().type(screen.getByPlaceholderText('تهران'), 'Shiraz')
      await user().type(
         screen.getByPlaceholderText('۰۹۱۲۳۴۵۶۷۸۹'),
         '09120000000'
      )
      await user().type(screen.getByPlaceholderText('۱۲۳۴۵۶۷۸۹۰'), '1234567890')
      await user().type(
         screen.getByPlaceholderText('خیابان، کوچه، پلاک، واحد'),
         'Main St'
      )
      await user().click(screen.getByRole('button', { name: 'ثبت نشانی' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'خطایی رخ داد. دوباره تلاش کنید.'
         )
      })
      vi.unstubAllGlobals()
   })
})

describe('profile switcher', () => {
   it('labels the current section from the pathname', () => {
      render(<UserCombobox initialValue="/profile/addresses" />)

      expect(screen.getAllByRole('button')[0]).toHaveTextContent('نشانی‌ها')
   })

   it('lists every destination', async () => {
      render(<UserCombobox initialValue="/profile/edit" />)

      await user().click(screen.getAllByRole('button')[0])

      const findAllByTextResult = await screen.findAllByText('نشانی‌ها')
      expect(findAllByTextResult.length).toBeGreaterThan(0)
      expect(screen.getAllByText('سفارش‌ها').length).toBeGreaterThan(0)
   })
})

describe('orders table', () => {
   it('renders a paid and an unpaid order differently', () => {
      const { container } = render(
         <OrdersTable
            data={[
               {
                  id: 'o1',
                  number: 'Order #1',
                  createdAt: '2024',
                  payable: '$5',
                  isPaid: true,
               },
               {
                  id: 'o2',
                  number: 'Order #2',
                  createdAt: '2024',
                  payable: '$6',
                  isPaid: false,
               },
            ]}
         />
      )

      expect(container.querySelectorAll('svg').length).toBeGreaterThan(1)
   })
})


describe('native modal', () => {
   it('closes when the dialog reports closed', async () => {
      const onClose = vi.fn()

      render(
         <Modal title="Hi" description="There" isOpen onClose={onClose}>
            <p>body</p>
         </Modal>
      )

      await user().keyboard('{Escape}')

      expect(onClose).toHaveBeenCalled()
   })

   it('renders nothing visible when closed', () => {
      render(
         <Modal
            title="Hi"
            description="There"
            isOpen={false}
            onClose={vi.fn()}
         />
      )

      expect(screen.queryByText('There')).not.toBeInTheDocument()
   })
})

describe('logout failure paths', () => {
   it('admin logout logs a network failure', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => {
            return Promise.reject(new Error('x'))
         })
      )
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
         /* noop */
      })

      render(<LogoutButton />)
      await user().click(screen.getByRole('button'))

      await waitFor(() => {
         expect(errorSpy).toHaveBeenCalled()
      })
      vi.unstubAllGlobals()
      errorSpy.mockRestore()
   })

})

function widgetStateSuccess() {
   widgetState.onSuccess?.({
      info: {
         secure_url: 'https://res.cloudinary.com/demo/image/upload/v1/x.png',
      },
   })
}

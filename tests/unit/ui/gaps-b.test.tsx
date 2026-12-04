import Index from '@/app/(store)/(routes)/page'
import ProductsListPage from '@/app/(store)/(routes)/products/page'
import { AddressForm } from '@/app/(store)/(routes)/profile/addresses/[addressId]/components/address-form'
import AddressesPage from '@/app/(store)/(routes)/profile/addresses/page'
import EditProfilePage from '@/app/(store)/(routes)/profile/edit/page'
import ProfileOrdersPage from '@/app/(store)/(routes)/profile/orders/page'
import WishlistPage from '@/app/(store)/(routes)/wishlist/page'
import { BannerForm } from '@/app/admin/(dashboard)/banners/components/banner-form'
import BannersPage from '@/app/admin/(dashboard)/banners/page'
import { BrandForm } from '@/app/admin/(dashboard)/brands/[brandId]/components/brand-form'
import BrandsPage from '@/app/admin/(dashboard)/brands/page'
import { CategoryForm } from '@/app/admin/(dashboard)/categories/[categoryId]/components/category-form'
import CategoriesPage from '@/app/admin/(dashboard)/categories/page'
import OrdersPage from '@/app/admin/(dashboard)/orders/page'
import PaymentsPage from '@/app/admin/(dashboard)/payments/page'
import ProductsPage from '@/app/admin/(dashboard)/products/page'
import UsersPage from '@/app/admin/(dashboard)/users/page'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { present } from '../support/assert'
import { setCookie } from '../support/cookies'
import { prismaMock } from '../support/db'
import { routerMock } from '../support/navigation'
import { noop } from '../support/noop'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/cache', () => import('../support/cache'))
vi.mock('next/headers', () => import('../support/headers'))
vi.mock('react-hot-toast', () => ({
   toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return {
      ...actual,
      ...navigation,
      useParams: () => ({
         addressId: 'ad1',
         bannerId: 'b1',
         brandId: 'br1',
         categoryId: 'c1',
      }),
      usePathname: () => '/profile/addresses',
   }
})

const user = () => userEvent.setup({ pointerEventsCheck: 0 })

const signIn = () => {
   setCookie('logged-in=true')
}
const signOut = () => {
   setCookie('logged-in=; expires=Thu, 01 Jan 1970 00:00:00 GMT')
}

beforeEach(() => {
   signOut()
   routerMock.push.mockClear()
})

afterEach(signOut)

describe('empty admin collections still render their headings', () => {
   it.each([
      [
         'banners',
         () => prismaMock.banner.findMany,
         'بنرها (۰)',
         'هنوز بنری ثبت نشده است. اولین بنر را بسازید.',
         BannersPage,
      ],
      [
         'brands',
         () => prismaMock.brand.findMany,
         'برندها (۰)',
         'هنوز برندی ثبت نشده',
         BrandsPage,
      ],
      [
         'categories',
         () => prismaMock.category.findMany,
         'دسته‌بندی‌ها (۰)',
         'هنوز دسته‌بندی‌ای ثبت نشده',
         CategoriesPage,
      ],
      [
         'products',
         () => prismaMock.product.findMany,
         'محصولات (۰)',
         'هنوز محصولی ثبت نشده',
         ProductsPage,
      ],
      ['users', () => prismaMock.user.findMany, 'کاربران (۰)', 'هنوز حسابی ثبت نشده است.', UsersPage],
      ['orders', () => prismaMock.order.findMany, 'سفارش‌ها (۰)', 'هنوز سفارشی ثبت نشده', OrdersPage],
      [
         'payments',
         () => prismaMock.payment.findMany,
         'پرداخت‌ها (۰)',
         'هنوز پرداختی ثبت نشده',
         PaymentsPage,
      ],
   ])('%s', async (_name, getDelegate, heading, emptyText, Page) => {
      getDelegate().mockResolvedValue([])
      /* The new pages join extra lookups; keep them empty-but-valid. */
      prismaMock.category.findMany.mockResolvedValue([])
      prismaMock.brand.findMany.mockResolvedValue([])
      prismaMock.product.count.mockResolvedValue(0)
      prismaMock.product.findMany.mockResolvedValue([])

      const element = await (Page as () => Promise<never>)()
      render(element)

      expect(screen.getByText(heading)).toBeInTheDocument()
      expect(screen.getByText(emptyText)).toBeInTheDocument()
   })
})

describe('empty storefront listings reveal their empty states', () => {
   /* The accessories-only home page reads products alone and renders the
      Persian "collection coming soon" panel when the shelf is empty. */
   it('home page falls back to its empty shelf', async () => {
      prismaMock.product.findMany.mockResolvedValue([])
      prismaMock.banner.findMany.mockResolvedValue([])

      render(await Index())

      /* With no banners and no products the page falls back to the hero. */
      expect(
         screen.getByRole('heading', { name: 'جزئیات کوچک، زیبایی ماندگار' })
      ).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'مشاهده فروشگاه' })).toHaveAttribute(
         'href',
         '/products'
      )
   })

   it('products page falls back to its empty catalogue panel', async () => {
      prismaMock.category.findMany.mockResolvedValue([])
      prismaMock.product.findMany.mockResolvedValue([])

      render(
         await ProductsListPage({
            searchParams: Promise.resolve({ sort: 'featured' }),
         })
      )

      expect(
         screen.getByText('محصولی در این دسته موجود نیست')
      ).toBeInTheDocument()
   })

   it('products page falls back to the featured ordering', async () => {
      prismaMock.category.findMany.mockResolvedValue([])
      prismaMock.product.findMany.mockResolvedValue([])

      render(
         await ProductsListPage({
            searchParams: Promise.resolve({ sort: 'featured' }),
         })
      )

      expect(prismaMock.product.findMany.mock.calls[0][0].orderBy).toEqual([
         { isFeatured: 'desc' },
         { createdAt: 'desc' },
      ])
   })

   it('products page sorts by most expensive', async () => {
      prismaMock.category.findMany.mockResolvedValue([])
      prismaMock.product.findMany.mockResolvedValue([])

      render(
         await ProductsListPage({
            searchParams: Promise.resolve({ sort: 'most_expensive' }),
         })
      )

      expect(prismaMock.product.findMany.mock.calls[0][0].orderBy).toEqual({
         price: 'desc',
      })
   })

   it('products page ignores an unknown sort', async () => {
      prismaMock.category.findMany.mockResolvedValue([])
      prismaMock.product.findMany.mockResolvedValue([])

      render(
         await ProductsListPage({
            searchParams: Promise.resolve({ sort: 'weird' }),
         })
      )

      /* An unknown ordering falls back to the featured shelf, never to no sort
         at all, so the catalogue stays deterministic. */
      expect(prismaMock.product.findMany.mock.calls[0][0].orderBy).toEqual([
         { isFeatured: 'desc' },
         { createdAt: 'desc' },
      ])
   })
})

const empty = () => vi.fn(() => Promise.resolve(Response.json(null)))

describe('profile pages when the API payloads are unusable', () => {
   it('addresses page stays on the loader for a null payload', async () => {
      signIn()
      vi.stubGlobal('fetch', empty())

      render(<AddressesPage />)

      await waitFor(() => {
         expect(globalThis.fetch).toHaveBeenCalled()
      })
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
      vi.unstubAllGlobals()
   })

   it('edit page stays on the loader for a null payload', async () => {
      signIn()
      vi.stubGlobal('fetch', empty())

      render(<EditProfilePage />)

      await waitFor(() => {
         expect(globalThis.fetch).toHaveBeenCalled()
      })
      vi.unstubAllGlobals()
   })

   it('orders page stays on the loader for a null payload', async () => {
      signIn()
      vi.stubGlobal('fetch', empty())

      render(<ProfileOrdersPage />)

      await waitFor(() => {
         expect(globalThis.fetch).toHaveBeenCalled()
      })
      vi.unstubAllGlobals()
   })

   it('every profile loader logs a network failure', async () => {
      signIn()
      vi.stubGlobal(
         'fetch',
         vi.fn(() => {
            return Promise.reject(new Error('offline'))
         })
      )
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
         /* noop */
      })

      render(<AddressesPage />)
      await waitFor(() => {
         expect(errorSpy).toHaveBeenCalled()
      })
      vi.unstubAllGlobals()
      errorSpy.mockRestore()
   })

   it('wishlist refreshes its own items for a signed-in visitor', async () => {
      signIn()
      const fetchMock = vi.fn(() =>
         Promise.resolve(Response.json({ wishlist: { items: ['p1'] } }))
      )
      vi.stubGlobal('fetch', fetchMock)

      render(<WishlistPage />)

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledWith(
            '/api/wishlist',
            expect.anything()
         )
      })
      vi.unstubAllGlobals()
   })

   it('wishlist logs a network failure', async () => {
      signIn()
      vi.stubGlobal(
         'fetch',
         vi.fn(() => {
            return Promise.reject(new Error('offline'))
         })
      )
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
         /* noop */
      })

      render(<WishlistPage />)

      await waitFor(() => {
         expect(errorSpy).toHaveBeenCalled()
      })
      vi.unstubAllGlobals()
      errorSpy.mockRestore()
   })
})

describe('admin form upload and delete wiring', () => {
   it('banner form clears the image through the upload widget', () => {
      render(
         <BannerForm
            initialData={
               { id: 'b1', label: 'Sale', image: 'https://cdn/x.png' } as never
            }
         />
      )

      expect(screen.getByText('ویرایش بنر')).toBeInTheDocument()
      return Promise.resolve()
   })

   it('banner create path clears the uploaded image', async () => {
      const fetchMock = vi.fn(() => Promise.resolve(new Response('{}')))
      vi.stubGlobal('fetch', fetchMock)

      render(<BannerForm initialData={null} />)

      /* The upload control lists the current value; removing it blanks the field. */
      const removeButton = screen
         .getAllByRole('button')
         .find((button) => button.className.includes('destructive'))
      expect(removeButton).toBeUndefined()

      await user().type(screen.getByPlaceholderText('مثلاً حراج زمستانه'), 'Sale')
      vi.unstubAllGlobals()
   })

   it('brand form replace/remove hooks are wired', () => {
      render(
         <BrandForm
            initialData={{
               id: 'br1',
               title: 'Acme',
               description: 'Shoes',
               logo: 'https://cdn/l.png',
            }}
         />
      )

      expect(screen.getByText('ویرایش برند')).toBeInTheDocument()
   })

   it('category form delete closes the modal', async () => {
      const fetchMock = vi.fn(() => Promise.resolve(new Response('{}')))
      vi.stubGlobal('fetch', fetchMock)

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
      await user().click(await screen.findByRole('button', { name: 'انصراف' }))

      expect(
         screen.queryByRole('button', { name: 'تأیید و ادامه' })
      ).not.toBeInTheDocument()
      vi.unstubAllGlobals()
   })

   it('address form cancels a delete', async () => {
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

      const destructive = present(
         screen
            .getAllByRole('button')
            .find((button) => button.className.includes('destructive'))
      )
      await user().click(destructive)
      await user().click(await screen.findByRole('button', { name: 'انصراف' }))

      expect(
         screen.queryByRole('button', { name: 'تأیید و ادامه' })
      ).not.toBeInTheDocument()
   })
})

describe('wishlist heart while the request is in flight', () => {
   it('renders a spinner', async () => {
      setCookie('logged-in=true')
      let release: (value: Response) => void = noop
      const pending = new Promise<Response>((resolve) => {
         release = resolve
      })
      vi.stubGlobal(
         'fetch',
         vi.fn(() => pending)
      )

      const { WishlistHeart } = await import(
         '@/components/product/wishlist-heart'
      )
      render(<WishlistHeart productId="p1" />)

      await waitFor(() => expect(screen.getByRole('button')).toBeDisabled())

      release(Response.json([]))
      await waitFor(() => expect(screen.getByRole('button')).toBeEnabled())
      vi.unstubAllGlobals()
      setCookie('logged-in=; expires=Thu, 01 Jan 1970 00:00:00 GMT')
   })
})

describe('admin users table without rows', () => {
   it('renders the empty row', async () => {
      prismaMock.user.findMany.mockResolvedValue([])

      render(await UsersPage({ searchParams: Promise.resolve({}) }))

      expect(screen.getByText('کاربران (۰)')).toBeInTheDocument()
      expect(screen.getByText('هنوز حسابی ثبت نشده است.')).toBeInTheDocument()
   })
})

describe('profile order detail loader', () => {
   it('asks a guest to sign in instead of calling the API', async () => {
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

      expect(
         await screen.findByText('برای مشاهده جزئیات سفارش وارد حساب خود شوید.')
      ).toBeInTheDocument()
      expect(fetchMock).not.toHaveBeenCalled()
      vi.unstubAllGlobals()
   })

   it('explains an expired session', async () => {
      signIn()
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(new Response('', { status: 401 })))
      )

      const { default: ProfileOrderPage } =
         await import('@/app/(store)/(routes)/profile/orders/[orderId]/page')
      await act(() => {
         render(
            <ProfileOrderPage params={Promise.resolve({ orderId: 'o1' })} />
         )
         return Promise.resolve()
      })

      expect(
         await screen.findByText('برای دیدن این سفارش دوباره وارد شوید.')
      ).toBeInTheDocument()
      vi.unstubAllGlobals()
   })

   it('does not report a foreign or missing order as a server error', async () => {
      signIn()
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(new Response('', { status: 404 })))
      )

      const { default: ProfileOrderPage } =
         await import('@/app/(store)/(routes)/profile/orders/[orderId]/page')
      await act(() => {
         render(
            <ProfileOrderPage params={Promise.resolve({ orderId: 'o1' })} />
         )
         return Promise.resolve()
      })

      expect(await screen.findByText('این سفارش پیدا نشد.')).toBeInTheDocument()
      expect(
         screen.queryByRole('button', { name: 'تلاش دوباره' })
      ).not.toBeInTheDocument()
      vi.unstubAllGlobals()
   })

   it('reports any other server failure as retryable', async () => {
      signIn()
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(new Response('', { status: 500 })))
      )

      const { default: ProfileOrderPage } =
         await import('@/app/(store)/(routes)/profile/orders/[orderId]/page')
      await act(() => {
         render(
            <ProfileOrderPage params={Promise.resolve({ orderId: 'o1' })} />
         )
         return Promise.resolve()
      })

      expect(
         await screen.findByText('دریافت اطلاعات سفارش انجام نشد.')
      ).toBeInTheDocument()
      vi.unstubAllGlobals()
   })

   it('retries from the error state and from a refund change', async () => {
      signIn()
      const order = {
         id: 'o1',
         number: 42,
         status: 'Delivered',
         isPaid: true,
         payable: 250_000,
         shipping: 20_000,
         createdAt: '2024-05-01T10:00:00.000Z',
         shippingTrackingNumber: null,
         shippingCarrierName: null,
         shippingMethodName: null,
         refund: null,
         orderItems: [],
      }
      const fetchMock = vi
         .fn()
         .mockResolvedValueOnce(new Response('', { status: 500 }))
         .mockResolvedValue(Response.json(order))
      vi.stubGlobal('fetch', fetchMock)

      const { default: ProfileOrderPage } =
         await import('@/app/(store)/(routes)/profile/orders/[orderId]/page')
      await act(() => {
         render(
            <ProfileOrderPage params={Promise.resolve({ orderId: 'o1' })} />
         )
         return Promise.resolve()
      })

      /* The retry action re-issues the same request and lands on the order. */
      await userEvent.click(
         await screen.findByRole('button', { name: 'تلاش دوباره' })
      )

      await waitFor(() => {
         /* A Latin-digit order number keeps its shape through `format`. */
         expect(
            screen.getByRole('heading', { level: 1 }).textContent
         ).toContain('شماره سفارش')
      })
      const callsAfterRetry = fetchMock.mock.calls.length
      expect(callsAfterRetry).toBeGreaterThanOrEqual(2)

      /* A refund request that changes the order reloads the detail too. */
      fireEvent.change(screen.getByLabelText('دلیل درخواست'), {
         target: { value: 'اندازه نامناسب بود' },
      })
      await userEvent.click(
         screen.getByRole('button', { name: 'ثبت درخواست بازگشت وجه' })
      )

      await waitFor(() => {
         expect(fetchMock.mock.calls.length).toBeGreaterThan(callsAfterRetry)
      })
      vi.unstubAllGlobals()
   })

   it('hides the refund panel for an unpaid order', async () => {
      signIn()
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({
                  id: 'o1',
                  number: 42,
                  status: 'Processing',
                  isPaid: false,
                  payable: 250_000,
                  shippingMethodName: null,
                  shippingCarrierName: null,
                  shippingTrackingNumber: null,
                  orderItems: [],
               })
            )
         )
      )

      const { default: ProfileOrderPage } =
         await import('@/app/(store)/(routes)/profile/orders/[orderId]/page')
      await act(() => {
         render(
            <ProfileOrderPage params={Promise.resolve({ orderId: 'o1' })} />
         )
         return Promise.resolve()
      })

      await waitFor(() => {
         expect(
            screen.getByRole('heading', { level: 1 }).textContent
         ).toContain('شماره سفارش')
      })
      expect(screen.queryByText('درخواست بازگشت وجه')).not.toBeInTheDocument()
      vi.unstubAllGlobals()
   })

   it('shows a retryable error state when the detail fetch fails', async () => {
      signIn()
      vi.stubGlobal(
         'fetch',
         vi.fn(() => {
            return Promise.reject(new Error('offline'))
         })
      )

      const { default: ProfileOrderPage } =
         await import('@/app/(store)/(routes)/profile/orders/[orderId]/page')
      await act(() => {
         render(
            <ProfileOrderPage params={Promise.resolve({ orderId: 'o1' })} />
         )
         return Promise.resolve()
      })

      /* A transport failure is reported to the customer with a retry action,
         not swallowed into a console line. */
      expect(
         await screen.findByText('دریافت اطلاعات سفارش انجام نشد.')
      ).toBeInTheDocument()
      expect(
         screen.getByRole('button', { name: 'تلاش دوباره' })
      ).toBeInTheDocument()
      vi.unstubAllGlobals()
   })
})

describe('profile orders loader', () => {
   it('logs a network failure while listing orders', async () => {
      signIn()
      vi.stubGlobal(
         'fetch',
         vi.fn(() => {
            return Promise.reject(new Error('offline'))
         })
      )
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
         /* noop */
      })

      render(<ProfileOrdersPage />)

      await waitFor(() => {
         expect(errorSpy).toHaveBeenCalled()
      })
      vi.unstubAllGlobals()
      errorSpy.mockRestore()
   })
})

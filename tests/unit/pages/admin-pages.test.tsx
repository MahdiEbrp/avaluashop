import ProductDetailPage, {
   generateMetadata,
} from '@/app/(store)/(routes)/products/[productId]/page'
import ProductsListPage from '@/app/(store)/(routes)/products/page'
import AddressPage from '@/app/(store)/(routes)/profile/addresses/[addressId]/page'
import AddressesPage from '@/app/(store)/(routes)/profile/addresses/page'
import EditProfilePage from '@/app/(store)/(routes)/profile/edit/page'
import ProfileOrderPage from '@/app/(store)/(routes)/profile/orders/[orderId]/page'
import OrdersProfilePage from '@/app/(store)/(routes)/profile/orders/page'
import WishlistPage from '@/app/(store)/(routes)/wishlist/page'
import BannerPage from '@/app/admin/(dashboard)/banners/[bannerId]/page'
import BannersLoading from '@/app/admin/(dashboard)/banners/loading'
import BannersPage from '@/app/admin/(dashboard)/banners/page'
import BrandPage from '@/app/admin/(dashboard)/brands/[brandId]/page'
import BrandsLoading from '@/app/admin/(dashboard)/brands/loading'
import BrandsPage from '@/app/admin/(dashboard)/brands/page'
import CategoryPage from '@/app/admin/(dashboard)/categories/[categoryId]/page'
import CategoriesLoading from '@/app/admin/(dashboard)/categories/loading'
import CategoriesPage from '@/app/admin/(dashboard)/categories/page'
import OrderPage from '@/app/admin/(dashboard)/orders/[orderId]/page'
import OrdersLoading from '@/app/admin/(dashboard)/orders/loading'
import OrdersPage from '@/app/admin/(dashboard)/orders/page'
import PaymentPage from '@/app/admin/(dashboard)/payments/[paymentId]/page'
import PaymentsLoading from '@/app/admin/(dashboard)/payments/loading'
import PaymentsPage from '@/app/admin/(dashboard)/payments/page'
import ProductPage from '@/app/admin/(dashboard)/products/[productId]/page'
import ProductsLoading from '@/app/admin/(dashboard)/products/loading'
import ProductsPage from '@/app/admin/(dashboard)/products/page'
import UserPage from '@/app/admin/(dashboard)/users/[userId]/page'
import UsersLoading from '@/app/admin/(dashboard)/users/loading'
import UsersPage from '@/app/admin/(dashboard)/users/page'
import { act, render, screen, waitFor } from '@testing-library/react'

import { setCookie } from '../support/cookies'
import { prismaMock } from '../support/db'
import { setHeaders } from '../support/headers'
import { notFound, routerMock } from '../support/navigation'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/cache', () => import('../support/cache'))
/* The address editor now reads the verified owner id from the request
   headers the proxy stamps, so `headers()` has to be a real double here. */
vi.mock('next/headers', () => import('../support/headers'))

/* The wishlist guard keys off the provider, whose default state is "loading". */
vi.mock('@/state/User', async () => {
   const actual =
      await vi.importActual<typeof import('@/state/User')>('@/state/User')

   return {
      ...actual,
      useUserContext: () => ({
         user: null,
         loading: false,
         refreshUser() {
            /* noop */
         },
      }),
   }
})

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return {
      ...actual,
      ...navigation,
      useParams: () => ({
         addressId: 'ad1',
         orderId: 'o1',
         bannerId: 'b1',
         brandId: 'br1',
         categoryId: 'c1',
         productId: 'p1',
         userId: 'u1',
         paymentId: 'pay1',
      }),
   }
})

const banner = {
   id: 'b1',
   label: 'Summer',
   image: '/s.png',
   mobileImage: null,
   linkUrl: null,
   isActive: true,
   sortOrder: 0,
   categories: [{ id: 'c1', title: 'Shoes', parentId: null, description: 'd', image: null, isActive: true, sortOrder: 0, createdAt: new Date('2024-01-01'), updatedAt: new Date('2024-01-01') }],
   createdAt: new Date('2024-01-02'),
   updatedAt: new Date('2024-01-02'),
}
const brand = {
   id: 'br1',
   title: 'Acme',
   products: [{}, {}],
   _count: { products: 2 },
}
const category = {
   id: 'c1',
   title: 'Shoes',
   products: [{}],
   description: 'b1',
   image: null,
   parentId: null,
   sortOrder: 0,
   isActive: true,
   _count: { products: 1 },
}
const product = {
   id: 'p1',
   title: 'Runner',
   description: 'Fast',
   price: 20,
   discount: 5,
   stock: 3,
   images: ['/r.png'],
   isAvailable: true,
   isFeatured: true,
   isFastDelivery: false,
   isPhysical: true,
   keywords: ['running'],
   categories: [{ id: 'c1', title: 'Shoes' }],
   brand: { id: 'br1', title: 'Acme' },
   orders: [{}],
   brandId: 'br1',
   _count: { orders: 1 },
   createdAt: new Date('2024-01-03'),
   /* The PDP reads these for the variant picker and the spec table; this
      fixture sells a plain, attribute-less product. */
   options: [],
   variants: [],
   attributeValues: [],
}
const order = {
   id: 'o1',
   number: 42,
   payable: 120,
   isPaid: true,
   status: 'Processing',
   createdAt: new Date('2024-02-01'),
   address: {},
   discountCode: null,
   refund: null,
   user: {
      id: 'u1',
      name: 'Ada',
      email: 'a@b.co',
      phone: '0912',
      addresses: [],
      payments: [],
      orders: [],
   },
   payments: [{ id: 'pay1', provider: { title: 'Stripe' } }],
   orderItems: [{ product: { ...product } }],
}
const user = {
   id: 'u1',
   name: 'Ada',
   createdAt: new Date('2024-01-01'),
   email: 'a@b.co',
   phone: '0912',
   isBanned: false,
   isCustomer: true,
   /* Empty = a customer. The list decides the type from roles, not from
      `isCustomer`, so every fixture that renders as a customer needs this. */
   roles: [] as { role: { id: string; labelKey: string; rank: number } }[],
   isActive: true,
   isEmailVerified: true,
   isPhoneVerified: false,
   isEmailSubscribed: false,
   isPhoneSubscribed: false,
   birthday: null,
   referralCode: null,
   updatedAt: new Date('2024-01-01'),
   /* The detail page counts these; it no longer loads the rows. */
   _count: { orders: 1, addresses: 1, payments: 0, productReviews: 0 },
   orders: [order],
}
const payment = {
   id: 'pay1',
   number: 7,
   status: 'Paid',
   payable: 120,
   isSuccessful: true,
   createdAt: new Date('2024-02-02'),
   updatedAt: new Date('2024-02-02'),
   provider: { title: 'Stripe' },
   user: { name: 'Ada' },
   order,
}

beforeEach(() => {
   routerMock.push.mockClear()
})

describe('admin list pages', () => {
   it('banners list', async () => {
      prismaMock.banner.findMany.mockResolvedValue([banner])
      prismaMock.banner.count.mockResolvedValue(1)
      prismaMock.category.findMany.mockResolvedValue([category])

      render(await BannersPage())

      expect(screen.getByText('بنرها (۱)')).toBeInTheDocument()
      expect(screen.getAllByText('Summer').length).toBeGreaterThan(0)
   })

   it('brands list', async () => {
      prismaMock.brand.findMany.mockResolvedValue([brand])
      prismaMock.brand.count
         .mockResolvedValueOnce(5)
         .mockResolvedValueOnce(2)
         .mockResolvedValueOnce(1)

      render(await BrandsPage())

      expect(screen.getByText('۳')).toBeInTheDocument()

      expect(screen.getByText('برندها (۱)')).toBeInTheDocument()
      expect(screen.getAllByText('Acme').length).toBeGreaterThan(0)
      expect(screen.getByText('صفحه ۱ از ۱')).toBeInTheDocument()
   })

   it('categories list', async () => {
      prismaMock.category.findMany.mockResolvedValue([category])

      render(await CategoriesPage())

      expect(screen.getByText('دسته‌بندی‌ها (۱)')).toBeInTheDocument()
   })

   it('brands list paginates past a page of brands', async () => {
      const many = Array.from({ length: 13 }, (_, index) => ({
         ...brand,
         id: `br-${index + 1}`,
         title: `برند ${index + 1}`,
         _count: { products: 1 },
      }))

      prismaMock.brand.findMany.mockResolvedValue(many.slice(0, 12))
      prismaMock.brand.count.mockResolvedValue(13)

      render(await BrandsPage({ searchParams: Promise.resolve({}) }))

      expect(screen.getByText('برندها (۱۳)')).toBeInTheDocument()
      expect(screen.getByText('صفحه ۱ از ۲')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'بعدی' })).toHaveAttribute(
         'href',
         '/admin/brands?page=2'
      )
   })

   it('brands list shows the previous-page link on page 2', async () => {
      prismaMock.brand.findMany.mockResolvedValue([brand])
      prismaMock.brand.count.mockResolvedValue(13)

      render(
         await BrandsPage({ searchParams: Promise.resolve({ page: '2' }) })
      )

      expect(screen.getByText('صفحه ۲ از ۲')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'قبلی' })).toHaveAttribute(
         'href',
         '/admin/brands?page=1'
      )
      expect(
         screen.queryByRole('link', { name: 'بعدی' })
      ).not.toBeInTheDocument()
   })

   it('categories list paginates the roots, keeping subtrees with their root', async () => {
      const roots = Array.from({ length: 13 }, (_, index) => ({
         ...category,
         id: `root-${index + 1}`,
         title: `ریشه ${index + 1}`,
         parentId: null,
         sortOrder: index,
         _count: { products: 0 },
      }))

      prismaMock.category.findMany.mockResolvedValue(roots)

      const first = render(
         await CategoriesPage({ searchParams: Promise.resolve({ page: '1' }) })
      )

      expect(screen.getByText('دسته‌بندی‌ها (۱۳)')).toBeInTheDocument()
      expect(screen.getAllByText('ریشه 12').length).toBeGreaterThan(0)
      expect(screen.queryAllByText('ریشه 13')).toHaveLength(0)
      expect(screen.getByRole('link', { name: 'بعدی' })).toBeInTheDocument()
      first.unmount()

      prismaMock.category.findMany.mockClear()
      render(
         await CategoriesPage({ searchParams: Promise.resolve({ page: '2' }) })
      )

      expect(screen.queryAllByText('ریشه 12')).toHaveLength(0)
      expect(screen.getAllByText('ریشه 13').length).toBeGreaterThan(0)
      expect(screen.getByRole('link', { name: 'قبلی' })).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'بعدی' })).not.toBeInTheDocument()
   })

   it('categories list prunes the tree by status and reports the visible count', async () => {
      prismaMock.category.findMany.mockResolvedValue([
         { ...category, id: 'r1', title: 'زیورآلات', isActive: true, parentId: null, _count: { products: 2 } },
         { ...category, id: 'c1', title: 'گردنبند', isActive: true, parentId: 'r1', sortOrder: 0, _count: { products: 1 } },
         { ...category, id: 'c2', title: 'گوشواره', isActive: false, parentId: 'r1', sortOrder: 1, _count: { products: 0 } },
         { ...category, id: 'r2', title: 'کیف', isActive: false, parentId: null, sortOrder: 1, _count: { products: 0 } },
      ])

      render(
         await CategoriesPage({
            searchParams: Promise.resolve({ status: 'inactive' }),
         })
      )

      /* The inactive branches survive (r2 plus c2), keeping r1 as the
         container — three visible nodes total. */
      expect(screen.getByText('دسته‌بندی‌ها (۳)')).toBeInTheDocument()
      expect(screen.getAllByText('گوشواره').length).toBeGreaterThan(0)
      expect(screen.getAllByText('کیف').length).toBeGreaterThan(0)
   })

   it('categories list prunes the tree by search query, keeping ancestors', async () => {
      prismaMock.category.findMany.mockResolvedValue([
         { ...category, id: 'r1', title: 'زیورآلات', isActive: true, parentId: null, _count: { products: 2 } },
         { ...category, id: 'c1', title: 'گردنبند', isActive: true, parentId: 'r1', sortOrder: 0, _count: { products: 1 } },
         { ...category, id: 'r2', title: 'کیف', isActive: true, parentId: null, sortOrder: 1, _count: { products: 4 } },
      ])

      render(
         await CategoriesPage({
            searchParams: Promise.resolve({ q: 'گردنبند' }),
         })
      )

      expect(screen.getByText('دسته‌بندی‌ها (۲)')).toBeInTheDocument()
      expect(screen.getAllByText('گردنبند').length).toBeGreaterThan(0)
      expect(screen.queryAllByText('کیف')).toHaveLength(0)
   })

   it('products list keeps every pager prop serialisable', async () => {
      prismaMock.product.count.mockResolvedValue(2)
      prismaMock.product.findMany.mockResolvedValue([product])
      prismaMock.category.findMany.mockResolvedValue([category])
      prismaMock.brand.findMany.mockResolvedValue([brand])

      const element = await ProductsPage()

      /* The App Router refuses to pass a function from a Server Component to a
         Client Component. `@testing-library/react` renders the tree directly
         and never crosses that boundary, so it cannot catch this — that is how
         `/admin/products` answered 500 in production with every test green.
         Walk the element tree and assert no function prop is headed for a
         client boundary. */
      const functions: string[] = []
      const walk = (node: unknown, path: string) => {
         if (node === null || typeof node !== 'object') return
         if (Array.isArray(node)) {
            for (const [index, child] of node.entries()) {
               walk(child, `${path}[${index}]`)
            }
            return
         }

         const candidate = node as {
            props?: Record<string, unknown>
            children?: unknown
         }
         for (const [key, value] of Object.entries(candidate.props ?? {})) {
            if (typeof value === 'function') functions.push(`${path}.${key}`)
         }
         walk(candidate.props?.children, path)
      }
      walk(element, 'page')

      expect(functions).toEqual([])
   })

   it('products list', async () => {
      prismaMock.product.count.mockResolvedValue(2)
      prismaMock.product.findMany.mockResolvedValue([
         product,
         { ...product, id: 'p2', title: 'Uncategorized', categories: [] },
      ])
      prismaMock.category.findMany.mockResolvedValue([category])
      prismaMock.brand.findMany.mockResolvedValue([brand])

      render(await ProductsPage())

      expect(screen.getByText('محصولات (۲)')).toBeInTheDocument()
      expect(screen.getAllByText('Runner').length).toBeGreaterThan(0)
   })

   it('orders list', async () => {
      prismaMock.order.findMany.mockResolvedValue([order])
      prismaMock.order.count.mockResolvedValue(1)

      render(await OrdersPage({ searchParams: Promise.resolve({}) }))

      expect(screen.getByText('سفارش‌ها (۱)')).toBeInTheDocument()
      /* Both the desktop table and the mobile card list render the number. */
      expect(screen.getAllByText('سفارش #۴۲').length).toBeGreaterThan(0)
   })

   it('orders list honours every filter', async () => {
      prismaMock.order.findMany.mockResolvedValue([])

      render(
         await OrdersPage({
            searchParams: Promise.resolve({
               userId: 'u1',
               sort: 'highest_payable',
               isPaid: 'true',
               brand: 'Acme',
               category: 'Shoes',
               page: '2',
               minPayable: '10',
               maxPayable: '100',
               q: 'علی',
               number: '۴۲',
               from: '2026-11-01',
               to: '2026-12-01',
            }),
         })
      )

      const args = prismaMock.order.findMany.mock.calls[0][0]
      expect(args.skip).toBe(12)
      expect(args.orderBy).toEqual({ payable: 'desc' })
      expect(args.where).toMatchObject({
         userId: 'u1',
         isPaid: true,
         number: 42,
         user: { name: { contains: 'علی', mode: 'insensitive' } },
      })
      expect(args.where.createdAt.gte).toBeInstanceOf(Date)
      expect(args.where.createdAt.lte).toBeInstanceOf(Date)
      expect(args.where.createdAt.lte.getTime()).toBeGreaterThan(
         args.where.createdAt.gte.getTime()
      )
   })

   it('orders list treats isPaid=false as a paid-status filter and swaps a reversed date range', async () => {
      prismaMock.order.findMany.mockResolvedValue([])

      render(
         await OrdersPage({
            searchParams: Promise.resolve({
               isPaid: 'false',
               from: '2026-12-10',
               to: '2026-12-01',
            }),
         })
      )

      const where = prismaMock.order.findMany.mock.calls[0][0].where
      expect(where.isPaid).toBe(false)
      expect(where.createdAt.gte.getTime()).toBeLessThan(
         where.createdAt.lte.getTime()
      )
   })

   it('orders list keeps a from-only and a to-only date bound independently', async () => {
      prismaMock.order.findMany.mockResolvedValue([])
      prismaMock.order.count.mockResolvedValue(0)

      const { unmount } = render(
         await OrdersPage({
            searchParams: Promise.resolve({ from: '2026-11-01' }),
         })
      )
      expect(
         prismaMock.order.findMany.mock.calls[0][0].where.createdAt.gte
      ).toBeInstanceOf(Date)
      expect(
         prismaMock.order.findMany.mock.calls[0][0].where.createdAt.lte
      ).toBeUndefined()
      unmount()

      render(
         await OrdersPage({
            searchParams: Promise.resolve({ to: '2026-12-01' }),
         })
      )
      expect(
         prismaMock.order.findMany.mock.calls[1][0].where.createdAt.lte
      ).toBeInstanceOf(Date)
      expect(
         prismaMock.order.findMany.mock.calls[1][0].where.createdAt.gte
      ).toBeUndefined()
   })

   it('orders list ignores malformed and overflowing query values', async () => {
      prismaMock.order.findMany.mockResolvedValue([])

      render(
         await OrdersPage({
            searchParams: Promise.resolve({
               number: '12a3',
               from: 'not-a-date',
               to: '2026-13-31',
               page: '0',
            }),
         })
      )

      const args = prismaMock.order.findMany.mock.calls[0][0]
      expect(args.where).toEqual({})
      expect(args.skip).toBe(0)
   })

   it('orders list rejects order numbers beyond the Int range', async () => {
      prismaMock.order.findMany.mockResolvedValue([])

      render(
         await OrdersPage({
            searchParams: Promise.resolve({ number: '99999999999999999999' }),
         })
      )

      expect(prismaMock.order.findMany.mock.calls[0][0].where).toEqual({})
   })

   it('orders list defaults to the first page with no filters, invalid page, or multi-page results', async () => {
      prismaMock.order.findMany.mockResolvedValue([])
      prismaMock.order.count.mockResolvedValue(25)

      const { unmount } = render(
         await OrdersPage({
            searchParams: Promise.resolve({
               page: 'abc',
               maxPayable: '50',
               category: 'Shoes',
               brand: '',
            }),
         })
      )
      unmount()
      render(
         await OrdersPage({
            searchParams: Promise.resolve({ minPayable: '10', brand: 'Acme' }),
         })
      )

      const args = prismaMock.order.findMany.mock.calls[0][0]
      expect(args.skip).toBe(0)
      expect(args.orderBy).toEqual({ createdAt: 'desc' })
      expect(screen.getByRole('link', { name: 'بعدی' })).toBeInTheDocument()
   })

   it('orders list ignores unparseable payable bounds', async () => {
      prismaMock.order.findMany.mockResolvedValue([])

      render(
         await OrdersPage({
            searchParams: Promise.resolve({
               minPayable: 'abc',
               maxPayable: 'xyz',
            }),
         })
      )

      expect(prismaMock.order.findMany.mock.calls[0][0].where).toEqual({})
   })

   it('orders list sorts by cheapest on demand', async () => {
      prismaMock.order.findMany.mockResolvedValue([])

      render(
         await OrdersPage({
            searchParams: Promise.resolve({ sort: 'lowest_payable' }),
         })
      )

      expect(prismaMock.order.findMany.mock.calls[0][0].orderBy).toEqual({
         payable: 'asc',
      })
   })

   it('users list with nullable fields and pagination', async () => {
      /* One `findMany` now: the page is a database page, not a slice of a
         merged in-memory list, so the fixture no longer needs a second
         (administrator) result to be queued. */
      prismaMock.user.findMany.mockResolvedValue([
         ...Array.from({ length: 12 }, (_, i) => ({
            ...user,
            id: `u${i + 10}`,
            name: `نام ${i}`,
            createdAt: new Date('2025-01-01'),
         })),
         user,
         { ...user, id: 'u2', name: null, email: null, phone: null },
      ])
      /* customers, administrators, banned, then the filtered total. */
      prismaMock.user.count
         .mockReset()
         .mockResolvedValueOnce(20) // customers
         .mockResolvedValueOnce(25) // administrators
         .mockResolvedValueOnce(0) // banned
         .mockResolvedValueOnce(45) // the filtered total the heading shows

      const { unmount } = render(
         await UsersPage({ searchParams: Promise.resolve({ page: '2' }) })
      )

      expect(screen.getByText('کاربران (۴۵)')).toBeInTheDocument()
      expect(screen.getAllByText('Ada')[0]).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'قبلی' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'بعدی' })).toBeInTheDocument()
      unmount()

      prismaMock.user.findMany.mockResolvedValue([])
      prismaMock.user.count.mockResolvedValue(0)
      render(
         await UsersPage({ searchParams: Promise.resolve({ page: 'invalid' }) })
      )
      expect(screen.getByText('کاربران (۰)')).toBeInTheDocument()
   })

   it('payments list', async () => {
      prismaMock.payment.findMany.mockResolvedValue([payment])
      prismaMock.payment.count.mockResolvedValue(1)
      prismaMock.payment.aggregate.mockResolvedValue({ _sum: { payable: 120 } })

      render(await PaymentsPage({ searchParams: Promise.resolve({}) }))

      expect(screen.getByText('پرداخت‌ها (۱)')).toBeInTheDocument()
      expect(screen.getAllByText('پرداخت #۷').length).toBeGreaterThan(0)
      const args = prismaMock.payment.findMany.mock.calls[0][0]

      expect(args.skip).toBe(0)
      expect(args.orderBy).toEqual({ createdAt: 'desc' })
   })

   it('payments list paginates forwards and backwards', async () => {
      prismaMock.payment.findMany.mockResolvedValue([payment])
      prismaMock.payment.count.mockResolvedValue(25)
      prismaMock.payment.aggregate.mockResolvedValue({ _sum: { payable: 120 } })

      const first = render(
         await PaymentsPage({ searchParams: Promise.resolve({ page: '1' }) })
      )

      expect(screen.getByRole('link', { name: 'بعدی' })).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'قبلی' })).not.toBeInTheDocument()
      first.unmount()

      prismaMock.payment.findMany.mockClear()
      const last = render(
         await PaymentsPage({ searchParams: Promise.resolve({ page: '3' }) })
      )

      expect(screen.getByRole('link', { name: 'قبلی' })).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'بعدی' })).not.toBeInTheDocument()
      last.unmount()
   })

   it('payments list honours every filter', async () => {
      prismaMock.payment.findMany.mockResolvedValue([])

      render(
         await PaymentsPage({
            searchParams: Promise.resolve({
               sort: 'highest_payable',
               status: 'Paid',
               page: '2',
               minAmount: '10',
               maxAmount: '100',
               q: 'علی',
               number: '۴۲',
               from: '2026-11-01',
               to: '2026-12-01',
            }),
         })
      )

      const args = prismaMock.payment.findMany.mock.calls[0][0]

      expect(args.skip).toBe(12)
      expect(args.orderBy).toEqual({ payable: 'desc' })
      expect(args.where).toMatchObject({
         status: 'Paid',
         number: 42,
         payable: { gte: 10, lte: 100 },
         user: { name: { contains: 'علی', mode: 'insensitive' } },
      })
      expect(args.where.createdAt.gte).toBeInstanceOf(Date)
      expect(args.where.createdAt.lte).toBeInstanceOf(Date)
   })

   it('payments list swaps a reversed date range and ignores malformed values', async () => {
      prismaMock.payment.findMany.mockResolvedValue([])

      render(
         await PaymentsPage({
            searchParams: Promise.resolve({
               status: 'banana',
               number: '12a3',
               page: '0',
               from: 'not-a-date',
               to: '2026-13-31',
            }),
         })
      )
      expect(prismaMock.payment.findMany.mock.calls[0][0].where).toEqual({})
      expect(prismaMock.payment.findMany.mock.calls[0][0].skip).toBe(0)

      render(
         await PaymentsPage({
            searchParams: Promise.resolve({ from: '2026-12-10', to: '2026-12-01' }),
         })
      )
      const where = prismaMock.payment.findMany.mock.calls[1][0].where

      expect(where.createdAt.gte.getTime()).toBeLessThan(
         where.createdAt.lte.getTime()
      )
   })
})

describe('admin loading placeholders', () => {
   it.each([
      ['banners', BannersLoading],
      ['brands', BrandsLoading],
      ['categories', CategoriesLoading],
      ['orders', OrdersLoading],
      ['payments', PaymentsLoading],
      ['products', ProductsLoading],
      ['users', UsersLoading],
   ])('%s', (_name, Loading) => {
      const { container } = render(<Loading />)

      expect(container.querySelector('svg')).not.toBeNull()
   })
})

describe('admin detail pages', () => {
   it('banner detail', async () => {
      prismaMock.banner.findUnique.mockResolvedValue(banner)
      prismaMock.category.findMany.mockResolvedValue([category])

      render(await BannerPage({ params: Promise.resolve({ bannerId: 'b1' }) }))

      expect(screen.getByText('ویرایش بنر')).toBeInTheDocument()
   })

   it('brand detail', async () => {
      prismaMock.brand.findUnique.mockResolvedValue(brand)

      render(await BrandPage({ params: Promise.resolve({ brandId: 'br1' }) }))

      expect(screen.getByText('ویرایش برند')).toBeInTheDocument()
   })

   it('category detail', async () => {
      prismaMock.category.findUnique.mockResolvedValue(category)
      prismaMock.category.findMany.mockResolvedValue([category])

      render(
         await CategoryPage({
            params: Promise.resolve({ categoryId: 'c1', id: 'b1' }),
         })
      )

      expect(screen.getByText('ویرایش دسته‌بندی')).toBeInTheDocument()
   })

   it('product detail', async () => {
      prismaMock.product.findUnique.mockResolvedValue(product)
      prismaMock.category.findMany.mockResolvedValue([category])
      prismaMock.brand.findMany.mockResolvedValue([brand])

      render(
         await ProductPage({ params: Promise.resolve({ productId: 'p1' }) })
      )

      expect(screen.getByText('ویرایش محصول')).toBeInTheDocument()
   })

   it('order detail', async () => {
      prismaMock.order.findUnique.mockResolvedValue(order)

      render(await OrderPage({ params: Promise.resolve({ orderId: 'o1' }) }))

      expect(screen.getByText('جزئیات سفارش')).toBeInTheDocument()
      /* The user panel is a collapsed accordion, so only its trigger is
         rendered until the visitor expands it. */
      expect(screen.getByText('اطلاعات مشتری')).toBeInTheDocument()
      expect(
         screen.getAllByText('مشخصات ثبت‌کننده سفارش.').length
      ).toBeGreaterThan(0)
   })

   it('order detail shows the refund panel only when a refund exists', async () => {
      prismaMock.order.findUnique.mockResolvedValue(order)

      const { unmount } = render(
         await OrderPage({ params: Promise.resolve({ orderId: 'o1' }) })
      )
      expect(screen.queryByText('بازگشت وجه')).not.toBeInTheDocument()
      unmount()

      prismaMock.order.findUnique.mockResolvedValue({
         ...order,
         status: 'RefundProcessing',
         refund: {
            id: 'rf1',
            amount: 250_000,
            reason: 'اندازه نامناسب بود',
            createdAt: new Date('2024-05-01T10:00:00.000Z'),
            updatedAt: new Date('2024-05-02T10:00:00.000Z'),
         },
      })

      render(await OrderPage({ params: Promise.resolve({ orderId: 'o1' }) }))

      /* The admin approves or denies the manual transfer in place. */
      expect(screen.getByText('بازگشت وجه')).toBeInTheDocument()
      expect(screen.getByText('اندازه نامناسب بود')).toBeInTheDocument()
   })

   it('order detail answers a missing order row with a 404', async () => {
      /* Matches the user detail page: a stale admin link must not render an
         empty shell that looks like a real (empty) order. */
      prismaMock.order.findUnique.mockResolvedValue(null)
      notFound.mockClear()

      await expect(
         OrderPage({ params: Promise.resolve({ orderId: 'gone' }) })
      ).rejects.toThrow()

      expect(notFound).toHaveBeenCalled()
   })

   it('user detail', async () => {
      prismaMock.user.findUnique.mockResolvedValue(user)

      render(await UserPage({ params: Promise.resolve({ userId: 'u1' }) }))

      /* The header names the person and their status; the body is the overview
         tab, which holds the editable profile form and the identity card. */
      expect(screen.getAllByText('Ada').length).toBeGreaterThan(0)
      expect(screen.getByText('فعال')).toBeInTheDocument()
      expect(screen.getByText('نام و نام خانوادگی')).toBeInTheDocument()
      expect(screen.getByText('هویت و تماس')).toBeInTheDocument()
      /* Each tab is a counted link — the count is in the label, so the match is
         a substring rather than an exact name. */
      for (const tab of ['سفارش‌ها', 'آدرس‌ها', 'پرداخت‌ها', 'نظرات', 'فعالیت']) {
         expect(
            screen.getByRole('link', {
               name: (accessibleName: string) => accessibleName.includes(tab),
            })
         ).toBeInTheDocument()
      }
   })

   it('opens the tab named in the URL, not always the overview', async () => {
      prismaMock.user.findUnique.mockResolvedValue(user)

      render(
         await UserPage({
            params: Promise.resolve({ userId: 'u1' }),
            searchParams: Promise.resolve({ tab: 'orders' }),
         })
      )

      /* The profile form belongs to the overview and must be absent here. */
      expect(screen.queryByText('نام و نام خانوادگی')).not.toBeInTheDocument()
      expect(screen.getAllByText('Ada').length).toBeGreaterThan(0)
   })

   it('treats an unknown tab as the overview', async () => {
      prismaMock.user.findUnique.mockResolvedValue(user)

      render(
         await UserPage({
            params: Promise.resolve({ userId: 'u1' }),
            searchParams: Promise.resolve({ tab: 'nope' }),
         })
      )

      expect(screen.getByText('نام و نام خانوادگی')).toBeInTheDocument()
   })

   it('answers a missing user with a 404 instead of throwing', async () => {
      /* A stale admin link used to reach the render and blow up on
         `user.orders`; the store-front pages already 404 here. */
      prismaMock.user.findUnique.mockResolvedValue(null)
      notFound.mockClear()

      await expect(
         UserPage({ params: Promise.resolve({ userId: 'ghost' }) })
      ).rejects.toThrow()

      expect(notFound).toHaveBeenCalled()
   })

   it('payment detail', async () => {
      prismaMock.payment.findUnique.mockResolvedValue(payment)

      render(
         await PaymentPage({ params: Promise.resolve({ paymentId: 'pay1' }) })
      )

      expect(screen.getAllByText(/پرداخت/).length).toBeGreaterThan(0)
   })

   it('payment detail for a missing payment', async () => {
      prismaMock.payment.findUnique.mockResolvedValue(null)

      render(
         await PaymentPage({ params: Promise.resolve({ paymentId: 'gone' }) })
      )

      expect(
         screen.getByText('این تراکنش پرداخت پیدا نشد.')
      ).toBeInTheDocument()
   })
})

describe('storefront product pages', () => {
   it('lists products with the facet controls', async () => {
      prismaMock.brand.findMany.mockResolvedValue([brand])
      prismaMock.category.findMany.mockResolvedValue([category])
      prismaMock.product.findMany.mockResolvedValue([product])
      prismaMock.productReview.groupBy.mockResolvedValue([])

      render(
         await ProductsListPage({
            searchParams: Promise.resolve({
               sort: 'least_expensive',
               isAvailable: 'true',
            }),
         })
      )

      expect(screen.getByText('فروشگاه اکسسوری')).toBeInTheDocument()
      expect(prismaMock.product.findMany.mock.calls[0][0].orderBy).toEqual({
         price: 'asc',
      })
   })

   it('narrows the catalogue to a single accessory category', async () => {
      prismaMock.category.findMany.mockResolvedValue([category])
      prismaMock.product.findMany.mockResolvedValue([])

      render(
         await ProductsListPage({
            searchParams: Promise.resolve({
               category: 'زیورآلات',
               isAvailable: 'true',
            }),
         })
      )

      const where = prismaMock.product.findMany.mock.calls[0][0].where
      expect(where.isAvailable).toBe(true)
      /* The category allow-list is gone: an administrator's category is
         matched by its own title, with no static whitelist beside it. */
      expect(where.categories).toEqual({ some: { title: 'زیورآلات' } })
   })

   it('keeps every accessory category without a filter', async () => {
      prismaMock.category.findMany.mockResolvedValue([])
      prismaMock.product.findMany.mockResolvedValue([])

      render(await ProductsListPage({ searchParams: Promise.resolve({}) }))

      const where = prismaMock.product.findMany.mock.calls[0][0].where
      expect(where.isAvailable).toBeUndefined()
      /* Without a filter there is no `categories` clause at all — every
         product in the shop is listable. */
      expect(where.categories).toBeUndefined()
      expect(prismaMock.category.findMany).toHaveBeenCalledWith(
         expect.not.objectContaining({ where: expect.anything() })
      )
   })

   it('clamps a bogus page number', async () => {
      prismaMock.brand.findMany.mockResolvedValue([])
      prismaMock.category.findMany.mockResolvedValue([])
      prismaMock.product.findMany.mockResolvedValue([])

      render(
         await ProductsListPage({
            searchParams: Promise.resolve({
               page: 'abc',
               brand: ['a', 'b'],
               category: 'x'.repeat(200),
            }),
         })
      )

      expect(prismaMock.product.findMany.mock.calls[0][0].skip).toBe(0)
   })

   it('caps an enormous page number', async () => {
      prismaMock.brand.findMany.mockResolvedValue([])
      prismaMock.category.findMany.mockResolvedValue([])
      prismaMock.product.findMany.mockResolvedValue([])

      render(
         await ProductsListPage({
            searchParams: Promise.resolve({ page: '99999999' }),
         })
      )

      expect(prismaMock.product.findMany.mock.calls[0][0].skip).toBe(
         (100_000 - 1) * 12
      )
   })

   it('treats a non-numeric page as the first page', async () => {
      prismaMock.brand.findMany.mockResolvedValue([])
      prismaMock.category.findMany.mockResolvedValue([])
      prismaMock.product.findMany.mockResolvedValue([])

      render(
         await ProductsListPage({
            searchParams: Promise.resolve({ page: '1e9' }),
         })
      )

      expect(prismaMock.product.findMany.mock.calls[0][0].skip).toBe(0)
   })

   it('treats a negative page as the first page', async () => {
      prismaMock.brand.findMany.mockResolvedValue([])
      prismaMock.category.findMany.mockResolvedValue([])
      prismaMock.product.findMany.mockResolvedValue([])

      render(
         await ProductsListPage({
            searchParams: Promise.resolve({ page: '-4' }),
         })
      )

      expect(prismaMock.product.findMany.mock.calls[0][0].skip).toBe(0)
   })

   it('renders a product with its breadcrumbs and data', async () => {
      prismaMock.product.findFirst.mockResolvedValue(product)
      prismaMock.productReview.groupBy.mockResolvedValue([])

      render(
         await ProductDetailPage({
            params: Promise.resolve({ productId: 'p1' }),
         })
      )

      expect(
         screen.getByRole('navigation', { name: 'مسیر صفحه' })
      ).toBeInTheDocument()
      expect(
         screen.getByRole('heading', { name: 'Runner' })
      ).toBeInTheDocument()
      /* PriceTag splits the amount and the «تومان» suffix into nested spans. */
      /* PriceTag renders «۱۵» and «تومان» in nested spans with no whitespace
         between them in textContent. */
      expect(
         screen.getAllByText((_, element) =>
            element?.tagName === 'SPAN' &&
            (element.textContent ?? '').replaceAll(/\s+/g, '') === '۱۵تومان'
         ).length
      ).toBeGreaterThan(0)
   })

   it('raises notFound for a missing product', async () => {
      prismaMock.product.findFirst.mockResolvedValue(null)

      await expect(
         ProductDetailPage({ params: Promise.resolve({ productId: 'gone' }) })
      ).rejects.toThrow('NEXT_NOT_FOUND')
      expect(notFound).toHaveBeenCalled()
   })

   it('builds open graph metadata from the product', async () => {
      prismaMock.product.findFirst.mockResolvedValue(product)

      const metadata = await generateMetadata({
         params: Promise.resolve({ productId: 'p1' }),
         searchParams: Promise.resolve({}),
      } as never)

      expect(metadata.title).toBe('Runner')
      expect(metadata.openGraph?.images).toEqual(['/r.png'])
   })

   it('builds metadata when product description is null', async () => {
      prismaMock.product.findFirst.mockResolvedValue({
         ...product,
         description: null,
      })

      const metadata = await generateMetadata({
         params: Promise.resolve({ productId: 'p1' }),
         searchParams: Promise.resolve({}),
      } as never)

      expect(metadata.openGraph?.description).toBeUndefined()
   })

   it('falls back to the Persian capture-all title without a product', async () => {
      prismaMock.product.findFirst.mockResolvedValue(null)

      const metadata = await generateMetadata({
         params: Promise.resolve({ productId: 'gone' }),
         searchParams: Promise.resolve({}),
      } as never)

      expect(metadata.title).toBe('محصول پیدا نشد')
   })
})

/* `useAuthenticated` reads the cookie synchronously, so the client pages only
   fetch once the visitor looks signed in. */
const signIn = () => {
   setCookie('logged-in=true')
}

const signOut = () => {
   setCookie('logged-in=; expires=Thu, 01 Jan 1970 00:00:00 GMT')
}

describe('storefront profile pages', () => {
   afterEach(signOut)

   it('addresses page loads the list', async () => {
      signIn()
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json([
                  {
                     id: 'ad1',
                     city: 'Tehran',
                     address: 'Main',
                     phone: '0912',
                     postalCode: '123',
                  },
               ])
            )
         )
      )

      render(<AddressesPage />)

      await waitFor(() =>
         expect(screen.getByText('Tehran')).toBeInTheDocument()
      )
      vi.unstubAllGlobals()
   })

   it('edit profile page loads the form', async () => {
      signIn()
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({ name: 'Ada', email: 'a@b.co', phone: '0912' })
            )
         )
      )

      render(<EditProfilePage />)

      await waitFor(() =>
         expect(screen.getByDisplayValue('Ada')).toBeInTheDocument()
      )
      vi.unstubAllGlobals()
   })

   it('orders page loads the table', async () => {
      signIn()
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json([
                  {
                     id: 'o1',
                     number: 42,
                     createdAt: '2024-02-01',
                     payable: 120,
                     isPaid: true,
                  },
               ])
            )
         )
      )

      render(<OrdersProfilePage />)

      await waitFor(() => expect(screen.getByText('#۴۲')).toBeInTheDocument())
      vi.unstubAllGlobals()
   })

   it('address detail page renders the form for the id', async () => {
      setHeaders({ 'x-user-id': 'user-1' })
      prismaMock.address.findFirst.mockResolvedValue({
         id: 'ad1',
         city: 'Tehran',
         address: 'Main',
         phone: '0912',
         postalCode: '123',
      })

      render(
         await AddressPage({ params: Promise.resolve({ addressId: 'ad1' }) })
      )

      expect(screen.getByText('ویرایش نشانی')).toBeInTheDocument()
   })

   it('address detail page raises notFound for an address the caller does not own', async () => {
      setHeaders({ 'x-user-id': 'user-1' })
      prismaMock.address.findFirst.mockResolvedValue(null)

      await expect(
         AddressPage({ params: Promise.resolve({ addressId: 'ad-other' }) })
      ).rejects.toThrow('NEXT_NOT_FOUND')
      expect(prismaMock.address.findFirst).toHaveBeenCalledWith(
         expect.objectContaining({
            where: { id: 'ad-other', userId: 'user-1' },
         })
      )
   })

   it('address detail page raises notFound when the request has no owner header', async () => {
      setHeaders({})

      await expect(
         AddressPage({ params: Promise.resolve({ addressId: 'ad1' }) })
      ).rejects.toThrow('NEXT_NOT_FOUND')
      expect(prismaMock.address.findFirst).not.toHaveBeenCalled()
   })

   it('address detail page renders the create form for the "new" segment', async () => {
      setHeaders({ 'x-user-id': 'user-1' })

      render(
         await AddressPage({ params: Promise.resolve({ addressId: 'new' }) })
      )

      expect(screen.getByText('افزودن نشانی')).toBeInTheDocument()
      expect(prismaMock.address.findFirst).not.toHaveBeenCalled()
   })

   it('order detail page loads the order id for a signed-in visitor', async () => {
      signIn()
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({
                  id: 'o1',
                  status: 'Processing',
                  shippingMethodName: null,
                  shippingCarrierName: null,
                  shippingTrackingNumber: null,
               })
            )
         )
      )

      /* `use(params)` suspends on first render; flushing inside `act` lets the
         promise settle and the page render its content. */
      await act(() => {
         render(
            <ProfileOrderPage params={Promise.resolve({ orderId: 'o1' })} />
         )
         return Promise.resolve()
      })

      await waitFor(() =>
         expect(screen.getByText(/شماره سفارش:\s*o1/)).toBeInTheDocument()
      )
      expect(
         screen.getByText(/وضعیت سفارش:\s*در حال پردازش/)
      ).toBeInTheDocument()
      expect(
         screen.getByText('کد رهگیری هنوز ثبت نشده است.')
      ).toBeInTheDocument()
      expect(screen.getByText(/روش ارسال:\s*—/)).toBeInTheDocument()
      expect(screen.getByText(/شرکت حمل‌ونقل:\s*—/)).toBeInTheDocument()
      expect(routerMock.push).not.toHaveBeenCalled()
      vi.unstubAllGlobals()
   })

   it('order detail page falls back to the raw status when it has no label', async () => {
      signIn()
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({
                  id: 'o3',
                  status: 'AwaitingCustoms',
                  shippingMethodName: null,
                  shippingCarrierName: null,
                  shippingTrackingNumber: null,
               })
            )
         )
      )

      await act(() => {
         render(
            <ProfileOrderPage params={Promise.resolve({ orderId: 'o3' })} />
         )
         return Promise.resolve()
      })

      await waitFor(() =>
         expect(screen.getByText(/AwaitingCustoms/)).toBeInTheDocument()
      )
      vi.unstubAllGlobals()
   })

   it('order detail page shows the tracking number and the shipping details', async () => {
      signIn()
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({
                  id: 'o2',
                  number: 42,
                  status: 'Shipped',
                  isPaid: true,
                  payable: 1800,
                  shipping: 200,
                  createdAt: '2026-01-01T00:00:00.000Z',
                  shippingMethodName: 'پست پیشتاز',
                  shippingCarrierName: 'پست',
                  shippingTrackingNumber: 'TRK-987',
                  orderItems: [
                     {
                        count: 2,
                        price: 1000,
                        discount: 100,
                        product: { title: 'کیف چرمی' },
                     },
                  ],
               })
            )
         )
      )

      await act(() => {
         render(
            <ProfileOrderPage params={Promise.resolve({ orderId: 'o2' })} />
         )
         return Promise.resolve()
      })

      await waitFor(() =>
         expect(screen.getByText('TRK-987')).toBeInTheDocument()
      )
      expect(screen.getByText(/روش ارسال:\s*پست پیشتاز/)).toBeInTheDocument()
      expect(screen.getByText(/شرکت حمل‌ونقل:\s*پست/)).toBeInTheDocument()
      expect(screen.getByText(/وضعیت سفارش:\s*ارسال شده/)).toBeInTheDocument()
      expect(
         screen.queryByText('کد رهگیری هنوز ثبت نشده است.')
      ).not.toBeInTheDocument()
      vi.unstubAllGlobals()
   })
})

describe('wishlist page', () => {
   it('prompts a guest to sign in once the session resolves', async () => {
      render(<WishlistPage />)

      await waitFor(() =>
         expect(
            screen.getByText('برای دیدن علاقه‌مندی‌ها وارد حساب خود شوید.')
         ).toBeInTheDocument()
      )
      expect(
         screen.getByRole('link', { name: 'ورود به حساب' })
      ).toHaveAttribute('href', '/login')
   })

   it('keeps a signed-in visitor on the page and renders saved wishlist products', async () => {
      signIn()
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(Response.json([product])))
      )
      render(<WishlistPage />)

      await waitFor(() =>
         expect(screen.getByText(product.title)).toBeInTheDocument()
      )
      vi.unstubAllGlobals()
   })
})


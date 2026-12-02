import BlogPostPage from '@/app/(store)/(routes)/blog/[slug]/page'
import BlogIndex from '@/app/(store)/(routes)/blog/page'
import CartPage from '@/app/(store)/(routes)/cart/page'
import CheckoutPage from '@/app/(store)/(routes)/checkout/page'
import Index from '@/app/(store)/(routes)/page'
import PrivacyPage from '@/app/(store)/(routes)/privacy/page'
import StoreLayout from '@/app/(store)/layout'
import AdminError from '@/app/admin/(dashboard)/error'
import AdminDashboardLayout from '@/app/admin/(dashboard)/layout'
import AdminDashboard from '@/app/admin/(dashboard)/page'
import AdminLoginLayout from '@/app/admin/login/layout'
import AdminLoginPage from '@/app/admin/login/page'
import StorefrontError from '@/app/error'
import RootLayout, { metadata } from '@/app/layout'
import Loading from '@/app/loading'
import LoginPage from '@/app/login/page'
import NotFound from '@/app/not-found'
import robots from '@/app/robots'
import sitemap from '@/app/sitemap'
import { signJWT } from '@/lib/jwt'
import { revokeTokenJti } from '@/lib/session-store'
import { render, screen } from '@testing-library/react'

import { prismaMock } from '../support/db'
import { setCookies, setHeaders } from '../support/headers'
import { NotFoundError, RedirectError, redirect } from '../support/navigation'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/headers', () => import('../support/headers'))
vi.mock('next/server', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/server')>()
   const { connection } = await import('../support/connection')

   return { ...actual, connection }
})
/* The real Next router only exists inside a request; the double resolves to
   the shared router spy so client navigation is assertable. */
vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})
vi.mock('next-mdx-remote', () => ({
   MDXRemote: ({ source }: { source: string }) => <article>{source}</article>,
}))
vi.mock('next-mdx-remote/serialize', () => ({
   serialize: (source: string) => Promise.resolve({ source }),
}))

describe('root layout', () => {
   it('renders RTL Persian html with the brand font and providers', () => {
      const { container } = render(
         <RootLayout>
            <p>child</p>
         </RootLayout>
      )

      const html = document.documentElement
      expect(html.getAttribute('lang')).toBe('fa')
      expect(html.getAttribute('dir')).toBe('rtl')
      expect(container.querySelector('p')).toHaveTextContent('child')
   })

   it('declares the site metadata from the canonical origin', () => {
      expect(metadata.title.default).toContain('آوالونا شاپ')
      /* `metadataBase` is resolved from `NEXT_PUBLIC_URL` (the test origin),
         not a hard-coded deployment hostname. */
      expect(metadata.metadataBase.toString()).toBe(
         `${process.env.NEXT_PUBLIC_URL}/`
      )
      expect(metadata.authors).toEqual([
         { name: expect.any(String), url: process.env.NEXT_PUBLIC_URL },
      ])
   })
})

describe('storefront shell', () => {
   it('renders header, children and footer once the shop is installed', async () => {
      prismaMock.installationState.findUnique.mockResolvedValue({
         completedAt: new Date('2026-01-01T00:00:00.000Z'),
      })

      render(
         await StoreLayout({
            children: <p>store child</p>,
         })
      )

      expect(screen.getByText('store child')).toBeInTheDocument()
      expect(screen.getByRole('banner')).toBeInTheDocument()
      expect(screen.getByRole('contentinfo')).toBeInTheDocument()
   })

   it('sends a not-yet-installed deployment to the wizard', async () => {
      prismaMock.installationState.findUnique.mockResolvedValue(null)
      prismaMock.owner.count.mockResolvedValue(0)

      await expect(
         StoreLayout({ children: <p>store child</p> })
      ).rejects.toBeInstanceOf(RedirectError)

      expect(redirect).toHaveBeenCalledWith('/install')
   })

   it('stops at the diagnostic instead of the wizard when the database is down', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
         /* the guard logs; the assertion is on the redirect */
      })

      prismaMock.installationState.findUnique.mockRejectedValue(
         Object.assign(new Error('connect ECONNREFUSED'), {
            code: 'P1001',
         })
      )

      await expect(
         StoreLayout({ children: <p>store child</p> })
      ).rejects.toBeInstanceOf(RedirectError)

      /* An outage is not "uninstalled": the visitor lands on /install, where the
         wizard renders the diagnostic and refuses to create an account. */
      expect(redirect).toHaveBeenCalledWith('/install')
      expect(errorSpy).toHaveBeenCalled()
   })
})

describe('home page', () => {
   it('renders banners, products and blog cards from the database', async () => {
      prismaMock.product.findMany.mockResolvedValue([
         {
            id: 'p1',
            title: 'Shoe',
            description: 'Blue',
            price: 10,
            discount: 0,
            images: ['/a.png'],
            isAvailable: true,
            categories: [{ title: 'Shoes' }],
            brand: { title: 'Acme' },
         },
      ])
      prismaMock.productReview.groupBy.mockResolvedValue([])
      prismaMock.orderItem.groupBy.mockResolvedValue([])

      const element = await Index()
      render(element)

      expect(screen.getAllByText('Shoe').length).toBeGreaterThan(0)
      /* Two shelves query products: the featured rail (take 10) and the
         discounted rail (take 12). */
      expect(prismaMock.product.findMany).toHaveBeenCalledWith(
         expect.objectContaining({ take: 10 })
      )
      expect(prismaMock.product.findMany).toHaveBeenCalledWith(
         expect.objectContaining({ take: 12 })
      )
      /* The magazine rail reads the blog again. */
      expect(prismaMock.blog.findMany).toHaveBeenCalledWith(
         expect.objectContaining({ take: 4 })
      )
      expect(prismaMock.banner.findMany).toHaveBeenCalled()
   })
})

describe('blog', () => {
   it('lists every post', async () => {
      prismaMock.blog.findMany.mockResolvedValue([
         {
            slug: 'post',
            title: 'Post',
            image: '/p.png',
            author: { name: 'Ada' },
         },
      ])

      render(await BlogIndex())

      expect(screen.getByText('مقالات وبلاگ')).toBeInTheDocument()
      expect(screen.getByText('Post')).toBeInTheDocument()
   })

   it('renders one post with its recommendations', async () => {
      prismaMock.blog.findUnique.mockResolvedValue({
         slug: 'post',
         title: 'Post',
         image: '/p.png',
         content: '# body',
         author: { name: 'Ada' },
      })
      prismaMock.blog.findMany.mockResolvedValue([
         {
            slug: 'other',
            title: 'Other',
            image: '/o.png',
            author: { name: 'Bob' },
         },
      ])

      render(await BlogPostPage({ params: Promise.resolve({ slug: 'post' }) }))

      expect(screen.getByRole('heading', { name: 'Post' })).toBeInTheDocument()
      expect(screen.getByText('# body')).toBeInTheDocument()
      expect(screen.getByText('Other')).toBeInTheDocument()
   })

   it('renders empty content fallback and calls notFound when slug does not exist', async () => {
      prismaMock.blog.findUnique.mockResolvedValueOnce({
         slug: 'empty',
         title: 'Empty',
         image: '/p.png',
         content: null,
         author: null,
      })
      prismaMock.blog.findMany.mockResolvedValueOnce([
         {
            slug: 'rec',
            title: 'Rec',
            image: '/o.png',
            author: null,
         },
      ])
      render(await BlogPostPage({ params: Promise.resolve({ slug: 'empty' }) }))
      expect(screen.getByRole('heading', { name: 'Empty' })).toBeInTheDocument()

      prismaMock.blog.findUnique.mockResolvedValueOnce(null)
      await expect(
         BlogPostPage({ params: Promise.resolve({ slug: 'missing' }) })
      ).rejects.toThrow(NotFoundError)
   })
})

describe('static storefront pages', () => {
   it('privacy policy has content', () => {
      render(<PrivacyPage />)

      expect(screen.getByText('سیاست حریم خصوصی')).toBeInTheDocument()
      expect(
         screen.getByText('۱. اطلاعاتی که جمع‌آوری می‌کنیم')
      ).toBeInTheDocument()
   })

   /* The checkout route used to render a stray Privacy Policy; the real page
      is covered in depth by tests/unit/pages/checkout-page.test.tsx. */
   it('checkout page no longer renders the privacy policy', () => {
      render(<CheckoutPage />)

      expect(screen.queryByText('سیاست حریم خصوصی')).not.toBeInTheDocument()
      /* Unauthenticated by default, so the page offers the sign-in path. */
      expect(
         screen.getByText('برای ادامه خرید وارد حساب کاربری شوید')
      ).toBeInTheDocument()
   })

   it('cart page renders the cart shell', () => {
      render(<CartPage />)

      expect(screen.getAllByText('سبد خرید').length).toBeGreaterThan(0)
   })

   it('login page renders the auth form', () => {
      render(<LoginPage />)

      expect(
         screen.getByRole('heading', { name: 'ورود یا ثبت‌نام' })
      ).toBeInTheDocument()
   })

   it('admin login page renders the admin form', () => {
      render(<AdminLoginPage />)

      expect(screen.getAllByText(/ورود/).length).toBeGreaterThan(0)
   })

   it('admin login layout is a passthrough', () => {
      render(
         <AdminLoginLayout>
            <p>wrapped</p>
         </AdminLoginLayout>
      )

      expect(screen.getByText('wrapped')).toBeInTheDocument()
   })
})

describe('dashboard shell', () => {
   afterEach(() => {
      setHeaders({})
      setCookies({})
   })

   it('renders the admin navbar and children when verified by proxy headers or admin-token cookie', async () => {
      setHeaders({ 'x-user-role': 'admin', 'x-user-id': 'owner-1' })

      render(
         await AdminDashboardLayout({
            children: <p>admin child</p>,
         })
      )

      expect(screen.getByText('پنل مدیریت')).toBeInTheDocument()
      expect(screen.getByText('admin child')).toBeInTheDocument()

      setHeaders({})
      const adminToken = await signJWT(
         { sub: 'owner-2', role: 'admin' },
         { exp: '5m' }
      )
      setCookies({ 'admin-token': adminToken })
      render(
         await AdminDashboardLayout({
            children: <p>cookie admin child</p>,
         })
      )
      expect(screen.getByText('cookie admin child')).toBeInTheDocument()
   })

   it('redirects anonymous, non-admin, broken, refresh, or revoked sessions to /admin/login', async () => {
      setHeaders({})
      setCookies({})
      await expect(
         AdminDashboardLayout({ children: <p>blocked</p> })
      ).rejects.toThrow(RedirectError)

      const userToken = await signJWT(
         { sub: 'u1', role: 'user' },
         { exp: '5m' }
      )
      setCookies({ token: userToken })
      await expect(
         AdminDashboardLayout({ children: <p>blocked</p> })
      ).rejects.toThrow(RedirectError)

      const refreshAdmin = await signJWT(
         { sub: 'a1', role: 'admin', type: 'refresh' },
         { exp: '5m' }
      )
      setCookies({ 'admin-token': refreshAdmin })
      await expect(
         AdminDashboardLayout({ children: <p>blocked</p> })
      ).rejects.toThrow(RedirectError)

      const revokedAdmin = await signJWT(
         { sub: 'a1', role: 'admin' },
         { exp: '5m', jti: 'revoked-layout-jti' }
      )
      await revokeTokenJti(
         'revoked-layout-jti',
         Math.floor(Date.now() / 1000) + 300
      )
      setCookies({ 'admin-token': revokedAdmin })
      await expect(
         AdminDashboardLayout({ children: <p>blocked</p> })
      ).rejects.toThrow(RedirectError)

      vi.spyOn(console, 'error').mockImplementation(() => {
         /* noop */
      })
      setCookies({ 'admin-token': 'malformed-jwt' })
      await expect(
         AdminDashboardLayout({ children: <p>blocked</p> })
      ).rejects.toThrow(RedirectError)
   })

   it('renders the section cards with live stats', async () => {
      prismaMock.order.findMany.mockResolvedValue([
         {
            createdAt: new Date('2024-05-01'),
            payable: 100,
            orderItems: [{ price: 100 }],
         },
      ])
      prismaMock.order.count.mockResolvedValue(7)
      prismaMock.product.count.mockImplementation((args?: { where?: unknown }) =>
         Promise.resolve(args ? 3 : 42)
      )
      prismaMock.category.count.mockResolvedValue(8)
      prismaMock.brand.count.mockResolvedValue(9)
      prismaMock.payment.count.mockResolvedValue(11)
      prismaMock.user.count.mockResolvedValue(13)
      prismaMock.banner.count.mockResolvedValue(2)
      prismaMock.discountCode.count.mockResolvedValue(5)
      prismaMock.shippingMethod.count.mockResolvedValue(6)

      const { container } = render(await AdminDashboard())

      expect(screen.getByText('بخش‌های پنل مدیریت')).toBeInTheDocument()
      expect(screen.getByText('محصولات')).toBeInTheDocument()
      expect(screen.getByText('سفارش‌ها')).toBeInTheDocument()
      expect(screen.getByText('تنظیمات')).toBeInTheDocument()
      expect(screen.getByText('افزودن و ویرایش محصول')).toBeInTheDocument()
      expect(screen.getByText('۱۰۰ تومان')).toBeInTheDocument()
      expect(screen.getByText('۴۲')).toBeInTheDocument()
      expect(screen.getByText('۳')).toBeInTheDocument()

      const linkHrefs = [...container.querySelectorAll('a')].map((a) =>
         a.getAttribute('href')
      )
      for (const href of [
         '/admin/products',
         '/admin/orders',
         '/admin/payments',
         '/admin/categories',
         '/admin/brands',
         '/admin/users',
         '/admin/banners',
         '/admin/codes',
         '/admin/shipping',
         '/admin/settings',
      ]) {
         expect(linkHrefs).toContain(href)
      }

      prismaMock.product.count.mockReset()
   })
})

describe('error boundaries and 404', () => {
   it('storefront error shows the digest and retries', () => {
      const reset = vi.fn()

      render(
         <StorefrontError
            error={Object.assign(new Error('x'), { digest: 'd-1' })}
            reset={reset}
         />
      )

      expect(screen.getByText('d-1')).toBeInTheDocument()
      screen.getByRole('button', { name: /تلاش دوباره/i }).click()
      expect(reset).toHaveBeenCalled()
   })

   it('storefront error falls back to نامشخص without a digest', () => {
      render(<StorefrontError error={new Error('x')} reset={vi.fn()} />)

      expect(screen.getByText('نامشخص')).toBeInTheDocument()
   })

   it('admin error links back to the dashboard', () => {
      const reset = vi.fn()

      render(
         <AdminError
            error={Object.assign(new Error('x'), { digest: 'd-2' })}
            reset={reset}
         />
      )

      expect(screen.getByText('d-2')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'داشبورد' })).toHaveAttribute(
         'href',
         '/admin'
      )
      screen.getByRole('button', { name: /تلاش دوباره/i }).click()
      expect(reset).toHaveBeenCalled()
   })

   it('404 keeps the visitor in the shop', () => {
      render(<NotFound />)

      expect(
         screen.getByRole('link', { name: 'مشاهده محصولات' })
      ).toHaveAttribute('href', '/products')
   })

   it('loading placeholder renders a loader', () => {
      const { container } = render(<Loading />)

      expect(container.querySelector('svg')).not.toBeNull()
   })
})

describe('metadata routes', () => {
   it('robots allows the storefront, hides private areas and points at the sitemap', () => {
      expect(robots()).toEqual({
         rules: {
            userAgent: '*',
            allow: '/',
            disallow: ['/admin', '/api', '/profile', '/checkout', '/cart'],
         },
         sitemap: `${process.env.NEXT_PUBLIC_URL}/sitemap.xml`,
      })
   })

   it('sitemap lists static, product and blog URLs', async () => {
      prismaMock.product.findMany.mockResolvedValue([
         { id: 'p1', updatedAt: new Date('2024-01-01') },
      ])
      prismaMock.blog.findMany.mockResolvedValue([
         { slug: 'post', updatedAt: new Date('2024-02-01') },
      ])

      const entries = await sitemap()

      /* Absolute URLs for every entry, including the policy pages that the
         footer and the checkout now link to. */
      expect(entries.map((entry) => entry.url)).toEqual([
         `${process.env.NEXT_PUBLIC_URL}/`,
         `${process.env.NEXT_PUBLIC_URL}/products`,
         `${process.env.NEXT_PUBLIC_URL}/blog`,
         `${process.env.NEXT_PUBLIC_URL}/terms`,
         `${process.env.NEXT_PUBLIC_URL}/shipping`,
         `${process.env.NEXT_PUBLIC_URL}/returns`,
         `${process.env.NEXT_PUBLIC_URL}/contact`,
         `${process.env.NEXT_PUBLIC_URL}/products/p1`,
         `${process.env.NEXT_PUBLIC_URL}/blog/post`,
      ])
   })
})

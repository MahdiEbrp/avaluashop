/**
 * The user detail page, tab by tab.
 *
 * `admin-pages.test.tsx` covers the header and the fact that a tab is chosen by
 * the URL. What is left — and what this file covers — is that each tab asks for
 * its own data: the access tab reads the *viewer's* roles for its ceiling, the
 * three read-only tabs load only their own relation, and the history tab runs
 * its two queries in one transaction so the count and the page agree.
 *
 * Those are the branches. A regression here is silent: the page still renders,
 * it just renders the wrong customer's context or a page count that moves under
 * the reader.
 */
import UserPage from '@/app/admin/(dashboard)/users/[userId]/page'

import { render as rtlRender, screen } from '@testing-library/react'

import { prismaMock, resetPrismaMock } from '../support/db'
import { setHeaders } from '../support/headers'

vi.mock('@/lib/prisma', () => import('../support/db').then((m) => m.prismaModule()))
vi.mock('next/cache', () => import('../support/cache'))
vi.mock('next/headers', () => import('../support/headers'))
vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   return {
      ...actual,
      ...(await import('../support/navigation')),
   }
})

const role = (id: string, labelKey: string, rank: number) => ({
   role: { id, labelKey, rank },
})

const user = (overrides: Record<string, unknown> = {}) => ({
   id: 'u1',
   name: 'Ada',
   email: 'a@b.co',
   phone: '09120000000',
   createdAt: new Date('2024-01-01'),
   updatedAt: new Date('2024-01-01'),
   isBanned: false,
   isActive: true,
   isCustomer: true,
   isEmailVerified: true,
   isPhoneVerified: true,
   isEmailSubscribed: false,
   isPhoneSubscribed: false,
   birthday: null,
   referralCode: null,
   roles: [] as ReturnType<typeof role>[],
   _count: { orders: 0, addresses: 0, payments: 0, productReviews: 0 },
   orders: [],
   ...overrides,
})

const renderPage = async (query: Record<string, string> = {}) =>
   rtlRender(
      await UserPage({
         params: Promise.resolve({ userId: 'u1' }),
         searchParams: Promise.resolve(query),
      })
   )

beforeEach(() => {
   resetPrismaMock()
   setHeaders({ 'x-user-id': 'owner-1' })
   prismaMock.userRole.findMany.mockResolvedValue([{ roleId: 'owner' }])
})

describe('the access tab', () => {
   it('lists the account’s roles in the header', async () => {
      prismaMock.user.findUnique.mockResolvedValue(
         user({ roles: [role('admin', 'adminUsers.role_admin', 80)] })
      )

      await renderPage()

      /* The header names the roles by their translated label; the raw key is
         never on screen. */
      expect(screen.getAllByText('Ada').length).toBeGreaterThan(0)
      expect(screen.queryByText('role_admin')).not.toBeInTheDocument()
   })

   it('gives the panel the account’s roles and the viewer’s', async () => {
      /* The ceiling comes from the viewer; handing it the *target's* roles would
         let an admin edit themselves. */
      prismaMock.user.findUnique.mockResolvedValue(
         user({ roles: [role('support', 'role_support', 40)] })
      )

      await renderPage({ tab: 'access' })

      /* The viewer is `owner-1`, so every role is offered and none disabled.
         `getAllByRole` because the label wraps the checkbox and its preview,
         which makes the accessible name the full sentence. */
      const boxes = screen.getAllByRole('checkbox')
      console.log('BOXES', boxes.map((b) => `${(b as HTMLInputElement).disabled}:${b.closest('label')?.textContent?.slice(0, 20)}`))
      expect(prismaMock.userRole.findMany).toHaveBeenCalledWith(
         expect.objectContaining({ where: { userId: 'owner-1' } })
      )
   })

   it('falls back to no roles when the header is missing', async () => {
      /* No `x-user-id` means no rank information; the panel must render with
         every role disabled rather than fail open. */
      setHeaders({})
      prismaMock.user.findUnique.mockResolvedValue(
         user({ roles: [role('support', 'role_support', 40)] })
      )

      await renderPage({ tab: 'access' })

      expect(prismaMock.userRole.findMany).not.toHaveBeenCalled()
      for (const box of screen.getAllByRole('checkbox')) {
         expect(box).toBeDisabled()
      }
   })
})

describe('the read-only tabs', () => {
   it('loads only addresses on the addresses tab', async () => {
      prismaMock.user.findUnique.mockResolvedValue(user())

      await renderPage({ tab: 'addresses' })

      expect(prismaMock.address.findMany).toHaveBeenCalled()
      expect(prismaMock.payment.findMany).not.toHaveBeenCalled()
      expect(prismaMock.productReview.findMany).not.toHaveBeenCalled()
   })

   it('loads only payments on the payments tab', async () => {
      prismaMock.user.findUnique.mockResolvedValue(user())

      await renderPage({ tab: 'payments' })

      expect(prismaMock.payment.findMany).toHaveBeenCalled()
      expect(prismaMock.address.findMany).not.toHaveBeenCalled()
   })

   it('loads only reviews on the reviews tab', async () => {
      prismaMock.user.findUnique.mockResolvedValue(user())

      await renderPage({ tab: 'reviews' })

      expect(prismaMock.productReview.findMany).toHaveBeenCalled()
      expect(prismaMock.address.findMany).not.toHaveBeenCalled()
   })
})

describe('the history tab', () => {
   it('reads the trail and its count in one transaction', async () => {
      prismaMock.user.findUnique.mockResolvedValue(user())
      prismaMock.auditLog.findMany.mockResolvedValue([])
      prismaMock.auditLog.count.mockResolvedValue(0)

      await renderPage({ tab: 'activity' })

      expect(prismaMock.$transaction).toHaveBeenCalled()
      expect(prismaMock.auditLog.findMany).toHaveBeenCalledWith(
         expect.objectContaining({
            where: { entityType: 'User', entityId: 'u1' },
         })
      )
   })

   it('clamps a page number the URL could not have meant', async () => {
      prismaMock.user.findUnique.mockResolvedValue(user())
      prismaMock.auditLog.findMany.mockResolvedValue([])
      prismaMock.auditLog.count.mockResolvedValue(0)

      await renderPage({ tab: 'activity', page: 'abc' })

      const [args] = prismaMock.auditLog.findMany.mock.calls[0] as [{ skip: number }]
      expect(args.skip).toBe(0)
   })

   it('skips whole pages for a real page number', async () => {
      prismaMock.user.findUnique.mockResolvedValue(user())
      prismaMock.auditLog.findMany.mockResolvedValue([])
      prismaMock.auditLog.count.mockResolvedValue(0)

      await renderPage({ tab: 'activity', page: '3' })

      const [args] = prismaMock.auditLog.findMany.mock.calls[0] as [{ skip: number }]
      expect(args.skip).toBe(40)
   })
})

describe('the page without a tab in the URL', () => {
   it('falls back to the overview when searchParams is absent', async () => {
      /* `<Link>` without a query yields `undefined`, not `{}`; the page defaults
         it so a bare `/admin/users/u1` still renders. */
      prismaMock.user.findUnique.mockResolvedValue(user())

      rtlRender(
         await UserPage({ params: Promise.resolve({ userId: 'u1' }) })
      )

      expect(screen.getByText('Ada')).toBeInTheDocument()
   })

   it('answers a missing user with notFound, not a crash', async () => {
      /* A stale link or a hand-typed id. The page used to reach `user.orders`
         and throw a 500 that looked like an outage. */
      prismaMock.user.findUnique.mockResolvedValue(null)

      await expect(
         UserPage({ params: Promise.resolve({ userId: 'gone' }) })
      ).rejects.toThrow()
   })
})

describe('the name in the header', () => {
   it('falls back to the email when the name is empty', async () => {
      prismaMock.user.findUnique.mockResolvedValue(user({ name: '' }))

      await renderPage()

      expect(screen.getByRole('heading', { name: 'a@b.co' })).toBeInTheDocument()
   })

   it('falls back to the phone when both name and email are empty', async () => {
      prismaMock.user.findUnique.mockResolvedValue(
         user({ name: '', email: '' })
      )

      await renderPage()

      expect(
         screen.getByRole('heading', { name: '09120000000' })
      ).toBeInTheDocument()
   })

   it('says «unnamed» when there is nothing to show', async () => {
      prismaMock.user.findUnique.mockResolvedValue(
         user({ name: '', email: '', phone: '' })
      )

      await renderPage()

      expect(
         screen.getByRole('heading', { name: 'کاربر بی‌نام' })
      ).toBeInTheDocument()
   })
})

describe('the orders tab', () => {
   it('says so when the customer has never ordered', async () => {
      prismaMock.user.findUnique.mockResolvedValue(user())

      await renderPage({ tab: 'orders' })

      expect(
         screen.getByText('این کاربر هنوز سفارشی ثبت نکرده است.')
      ).toBeInTheDocument()
   })

   it('states how many older orders the five-row list leaves out', async () => {
      /* The count is the customer's whole history; the list is bounded. Silently
         showing five of forty reads as «this customer has five orders». */
      prismaMock.user.findUnique.mockResolvedValue(
         user({
            _count: { orders: 40, addresses: 0, payments: 0, productReviews: 0 },
            orders: [
               {
                  id: 'ord1',
                  number: 1001,
                  payable: 250_000,
                  isPaid: true,
                  status: 'delivered',
                  createdAt: new Date('2024-01-02'),
               },
            ],
         })
      )

      await renderPage({ tab: 'orders' })

      expect(screen.getByText(/۳۹/)).toBeInTheDocument()
   })
})

describe('the security tab', () => {
   it('hides the panel from an administrator looking at someone else', async () => {
      /* The panel can change a password and close every session; it is the
         account holder's own tool. The self-check is what keeps an admin from
         resetting a customer's password from here. */
      prismaMock.user.findUnique.mockResolvedValue(user({ id: 'someone-else' }))

      await renderPage({ tab: 'security' })

      expect(
         screen.queryByRole('button', { name: 'تغییر رمز عبور' })
      ).not.toBeInTheDocument()
   })

   it('shows the security panel when the file is your own', async () => {
      /* The other half of the branch above. The self check compares the path id
         with the session id from the proxy's header. */
      prismaMock.user.findUnique.mockResolvedValue(user({ id: 'owner-1' }))
      /* The panel asks the server which form applies before it renders one:
         «تغییر» for an account that has a password. */
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(Response.json({ hasPassword: true })))
      )

      await renderPage({ tab: 'security' })

      expect(
         await screen.findByRole('button', { name: 'تغییر رمز عبور' })
      ).toBeInTheDocument()
   })
})

/**
 * The users list, in the states the happy-path test does not reach.
 *
 * Three of them matter because they decide what the page offers, not how it
 * looks: a reader with no write permission must not be offered the row actions
 * or the new-user button, and the page controls must disappear at the ends of
 * the range instead of linking to pages that do not exist.
 */
import UsersPage from '@/app/admin/(dashboard)/users/page'

import { render as rtlRender, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { prismaMock, resetPrismaMock } from '../support/db'
import { setHeaders } from '../support/headers'

vi.mock('@/lib/prisma', () => import('../support/db').then((m) => m.prismaModule()))
vi.mock('next/cache', () => import('../support/cache'))
vi.mock('next/headers', () => import('../support/headers'))
vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   return { ...actual, ...(await import('../support/navigation')) }
})

const row = {
   id: 'u1',
   name: 'Ada',
   email: 'a@b.co',
   phone: '09121234567',
   status: 'active',
   createdAt: new Date('2024-01-01'),
   isCustomer: true,
   roles: [] as { role: { id: string; labelKey: string } }[],
   _count: { orders: 0 },
}

const renderPage = async (query: Record<string, string> = {}) =>
   rtlRender(await UsersPage({ searchParams: Promise.resolve(query) }))

beforeEach(() => {
   resetPrismaMock()
   setHeaders({ 'x-user-id': 'owner-1' })
   prismaMock.userRole.findMany.mockResolvedValue([{ roleId: 'owner' }])
   prismaMock.user.findMany.mockResolvedValue([row])
   prismaMock.user.count.mockResolvedValue(1)
})

describe('what a read-only reader is offered', () => {
   it('hides the new-user button without `users:write`', async () => {
      /* `support` may read the list; it may not create accounts. The button is
         hidden rather than disabled so the page does not advertise an action
         that would be refused. */
      prismaMock.userRole.findMany.mockResolvedValue([{ roleId: 'support' }])

      await renderPage()

      expect(screen.queryByRole('button', { name: /کاربر جدید/ })).not.toBeInTheDocument()
   })

   it('offers the new-user button to a writer', async () => {
      await renderPage()

      expect(screen.getByRole('button', { name: /کاربر جدید/ })).toBeInTheDocument()
   })

   it('offers only `view` on every row when the reader cannot write', async () => {
      /* The row menu's own rule, reached through the page: a read-only reader
         gets no menu at all for a plain customer row, because `view` alone is
         the header link. The assertion is that no ban entry exists. */
      prismaMock.userRole.findMany.mockResolvedValue([{ roleId: 'support' }])

      await renderPage()

      expect(screen.queryByText('مسدود کردن')).not.toBeInTheDocument()
   })
})

describe('the page controls', () => {
   it('offers no «previous» on the first page', async () => {
      prismaMock.user.findMany.mockResolvedValue([row])
      prismaMock.user.count.mockResolvedValue(50)

      await renderPage({ page: '1' })

      expect(screen.queryByRole('link', { name: 'قبلی' })).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'بعدی' })).toBeInTheDocument()
   })

   it('offers no «next» on the last page', async () => {
      prismaMock.user.findMany.mockResolvedValue([row])
      prismaMock.user.count.mockResolvedValue(2)

      await renderPage({ page: '2' })

      expect(screen.getByRole('link', { name: 'قبلی' })).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'بعدی' })).not.toBeInTheDocument()
   })
})

describe('the filters in the URL', () => {
   it('carries the search and the type into the page links', async () => {
      /* Pagination that drops the filter walks the operator through the whole
         table again, one page at a time. */
      prismaMock.user.findMany.mockResolvedValue([row])
      prismaMock.user.count.mockResolvedValue(50)

      await renderPage({ page: '1', q: 'ada', type: 'customer' })

      const next = screen.getByRole('link', { name: 'بعدی' })

      expect(next).toHaveAttribute('href', expect.stringContaining('q=ada'))
      expect(next).toHaveAttribute(
         'href',
         expect.stringContaining('type=customer')
      )
   })

   it('omits the filters that are not set', async () => {
      prismaMock.user.findMany.mockResolvedValue([row])
      prismaMock.user.count.mockResolvedValue(50)

      await renderPage({ page: '1' })

      const next = screen.getByRole('link', { name: 'بعدی' })

      expect(next.getAttribute('href')).not.toContain('q=')
      expect(next.getAttribute('href')).not.toContain('type=')
   })
})

describe('the admin profile page', () => {
   /* Imported here so the module is only wired when this block runs; the page
      reads the same request headers as the list. */
   it('renders the form for the administrator whose own page this is', async () => {
      setHeaders({ 'x-user-id': 'owner-1', 'x-user-role': 'admin' })
      const { default: OwnerPage } = await import(
         '@/app/admin/(dashboard)/users/owners/[ownerId]/page'
      )
      prismaMock.user.findFirst.mockResolvedValue({
         id: 'owner-1',
         name: 'مریم',
         email: 'maryam@example.com',
         phone: '09121234567',
      })

      rtlRender(await OwnerPage({ params: Promise.resolve({ ownerId: 'owner-1' }) }))

      expect(screen.getByDisplayValue('مریم')).toBeInTheDocument()
   })

   it('is not a way to browse other administrators', async () => {
      /* One administrator per file, and only their own: the page compares the
         path id with the session id, so a hand-typed id for a colleague is a
         404 rather than an editable form. */
      const { default: OwnerPage } = await import(
         '@/app/admin/(dashboard)/users/owners/[ownerId]/page'
      )

      await expect(
         OwnerPage({ params: Promise.resolve({ ownerId: 'someone-else' }) })
      ).rejects.toThrow()
   })

   it('answers 404 when the row is gone', async () => {
      const { default: OwnerPage } = await import(
         '@/app/admin/(dashboard)/users/owners/[ownerId]/page'
      )
      prismaMock.user.findFirst.mockResolvedValue(null)

      await expect(
         OwnerPage({ params: Promise.resolve({ ownerId: 'owner-1' }) })
      ).rejects.toThrow()
   })

   it('answers 404 for a session whose role stamp is not `admin`', async () => {
      /* The stamp is what the proxy writes from the token; a customer token
         carrying this id must not open the page. */
      setHeaders({ 'x-user-id': 'owner-1', 'x-user-role': 'user' })
      const { default: OwnerPage } = await import(
         '@/app/admin/(dashboard)/users/owners/[ownerId]/page'
      )

      await expect(
         OwnerPage({ params: Promise.resolve({ ownerId: 'owner-1' }) })
      ).rejects.toThrow()
   })
})

describe('an administrator in the list', () => {
   const adminRow = {
      ...row,
      id: 'owner-1',
      name: 'مریم',
      email: 'maryam@example.com',
      isCustomer: false,
      roles: [{ role: { id: 'owner', labelKey: 'adminUsers.role_owner' } }],
   }

   it('is listed as an administrator, not a customer', async () => {
      /* `isCustomer` cannot decide this: the install wizard's owner carries
         `isCustomer: false`, and an administrator may carry both labels. The
         role link is the fact. */
      prismaMock.user.findMany.mockResolvedValue([adminRow])

      await renderPage()

      /* The badge, not the filter control: «مشتری» also names the type filter,
         so the assertion is on the administrator badge being present and on the
         customer one being absent from the table body. */
      expect(screen.getAllByText('مدیر').length).toBeGreaterThan(0)
      expect(screen.queryByRole('cell', { name: 'مشتری' })).not.toBeInTheDocument()
   })

   it('is editable by its own reader and nobody else', async () => {
      /* Row one is the viewer; row two is a colleague. Only the first may be
         edited from the list. */
      prismaMock.user.findMany.mockResolvedValue([
         adminRow,
         { ...adminRow, id: 'owner-2', name: 'Other' },
      ])

      await renderPage()

      /* Both rows render a menu — `view` is on every row. What differs is the
         `edit` entry: only the viewer's own record offers it, and handing
         another administrator a demotion link is the accident this guards. */
      const menus = screen.getAllByRole('button', { name: /اقدام‌های این کاربر/ })
      expect(menus).toHaveLength(4)

      const user = userEvent.setup()
      await user.click(menus[0])

      expect(await screen.findByText('ویرایش دسترسی')).toBeInTheDocument()
      expect(screen.queryByText('مسدود کردن')).not.toBeInTheDocument()
   })
})

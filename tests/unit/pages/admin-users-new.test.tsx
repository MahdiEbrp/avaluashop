import { UsersFilters } from '@/app/admin/(dashboard)/users/components/filters'
import { UsersTable } from '@/app/admin/(dashboard)/users/components/table'
import { OwnerForm } from '@/app/admin/(dashboard)/users/owners/[ownerId]/owner-form'
import OwnerPage from '@/app/admin/(dashboard)/users/owners/[ownerId]/page'
import UsersPage from '@/app/admin/(dashboard)/users/page'
import ResetPasswordPage from '@/app/admin/login/reset-password/page'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { toast } from 'react-hot-toast'

import { prismaMock } from '../support/db'
import { setHeaders } from '../support/headers'
import { routerMock } from '../support/navigation'

let params = new URLSearchParams()
vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/headers', () => import('../support/headers'))
vi.mock('next/navigation', async () => ({
   ...(await import('../support/navigation')),
   useRouter: () => routerMock,
   useSearchParams: () => params,
}))
vi.mock('react-hot-toast', () => ({
   toast: { success: vi.fn(), error: vi.fn() },
}))
const owner = {
   id: 'o1',
   email: 'owner@example.com',
   name: 'مدیر',
   phone: null,
   createdAt: new Date('2026-01-02'),
   isBanned: false,
   isEmailVerified: true,
   isPhoneVerified: false,
   isCustomer: false,
   roles: [{ role: { id: 'owner', rank: 100 } }] as {
      role: { id: string; rank: number }
   }[],
   _count: { orders: 0 },
}
const customer = {
   id: 'u1',
   email: 'user@example.com',
   name: 'مشتری',
   phone: null,
   createdAt: new Date('2026-01-01'),
   isBanned: false,
   isEmailVerified: true,
   isPhoneVerified: false,
   isCustomer: true,
   roles: [] as { role: { id: string; rank: number } }[],
   _count: { orders: 3 },
}
beforeEach(() => {
   /* Queued `mockResolvedValueOnce` values survive between tests unless the
      mock itself is cleared — a leftover from the previous case is how "the
      page showed (1)" happened with a count of zero configured here. */
   prismaMock.user.count.mockReset()
   prismaMock.user.findMany.mockReset()
   prismaMock.user.findFirst.mockReset()
   params = new URLSearchParams()
   setHeaders({ 'x-user-id': 'o1', 'x-user-role': 'admin' })
   routerMock.push.mockClear()
   routerMock.refresh.mockClear()
   vi.mocked(toast.success).mockClear()
   vi.mocked(toast.error).mockClear()
})
afterEach(() => {
   vi.unstubAllGlobals()
})

describe('users list', () => {
   it('lists both kinds of account from one paged query', async () => {
      /* The page no longer runs two searches and merges them; it asks for one
         page and renders what comes back. The fixtures therefore no longer
         need to be queued in a particular order. */
      prismaMock.user.count.mockResolvedValue(2)
      prismaMock.user.findMany.mockResolvedValue([customer, owner])

      render(await UsersPage())

      /* The heading is «کاربران ({count})» and React splits the interpolated
         count into its own text node, so an exact text match misses it. */
      expect(document.body.textContent).toContain('کاربران')
      /* Both types are labelled in the table. */
      expect(screen.getAllByText('مدیر').length).toBeGreaterThan(0)
      expect(screen.getAllByText('مشتری').length).toBeGreaterThan(0)
      expect(
         screen.getAllByRole('link', { name: '۳ سفارش' })[0]
      ).toHaveAttribute('href', '/admin/orders?userId=u1')
      /* No credential column may reach the page. */
      expect(prismaMock.user.findMany).toHaveBeenCalledWith(
         expect.objectContaining({
            select: expect.not.objectContaining({ passwordHash: true }),
         })
      )
      /* One read, with a page and an order — not two reads and a sort. */
      expect(prismaMock.user.findMany).toHaveBeenCalledTimes(1)
      expect(prismaMock.user.findMany).toHaveBeenCalledWith(
         expect.objectContaining({ take: 12, skip: 0 })
      )
   })
   it('hides the actions a read-only administrator may not take', async () => {
      /* `sales` holds no `users` write permission, so no row gets a menu item
         beyond "view". Nothing is disabled — the items are absent. */
      prismaMock.user.count.mockResolvedValue(1)
      prismaMock.user.findMany.mockResolvedValue([
         { ...customer, roles: [{ role: { id: 'owner', rank: 100 } }] },
      ])
      const { prismaMock: db } = await import('../support/db')
      db.userRole.findMany.mockResolvedValue([{ roleId: 'sales' }])

      render(await UsersPage())

      expect(screen.queryByRole('button', { name: /مسدود/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'ویرایش' })).not.toBeInTheDocument()
   })
   it('shows a filtered empty state for customer-only queries', async () => {
      prismaMock.user.count.mockResolvedValue(0)
      prismaMock.user.findMany.mockResolvedValue([])

      render(
         await UsersPage({
            searchParams: Promise.resolve({ type: 'customer', q: 'missing' }),
         })
      )

      expect(
         screen.getByText(/کاربری با این فیلترها پیدا نشد/)
      ).toBeInTheDocument()
   })
   it('clears an empty filter from the URL', () => {
      params = new URLSearchParams('page=2')
      render(<UsersFilters />)
      fireEvent.click(screen.getByRole('button', { name: 'فیلتر کاربران' }))
      fireEvent.click(screen.getByRole('button', { name: 'اعمال فیلترها' }))
      expect(routerMock.push).toHaveBeenCalledWith('/admin/users')
   })
   it('tolerates a missing customer order count', () => {
      render(
         <UsersTable
            data={[
               {
                  id: 'u1',
                  type: 'customer',
                  name: null,
                  email: null,
                  phone: null,
                  orders: null,
                  status: 'active',
                  createdAt: new Date('2025-01-01'),
                  canEdit: true,
                  actions: ['view'],
               },
            ]}
         />
      )
      expect(
         screen.getAllByRole('link', { name: '۰ سفارش' }).length
      ).toBeGreaterThan(0)
   })
   it('filters by URL and resets the page', () => {
      params = new URLSearchParams('q=ali&page=3')
      render(<UsersFilters />)
      expect(
         screen.getByRole('button', { name: 'فیلتر کاربران' })
      ).toHaveAttribute('aria-expanded', 'true')
      /* The type selector is gone: the segment lives in the tab strip, which
         has its own test. A search still resets to page 1, because page 3 of
         "all" is not page 3 of the filtered list. */
      fireEvent.change(screen.getByLabelText('جستجوی نام، ایمیل یا تلفن'), {
         target: { value: ' test ' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'اعمال فیلترها' }))
      expect(routerMock.push).toHaveBeenCalledWith('/admin/users?q=test')
      fireEvent.click(screen.getByRole('button', { name: 'پاک‌کردن فیلترها' }))
      expect(routerMock.push).toHaveBeenCalledWith('/admin/users')
   })
})

describe('owner page and form', () => {
   it('blocks another owner, handles missing account, and renders own account', async () => {
      await expect(
         OwnerPage({ params: Promise.resolve({ ownerId: 'other' }) })
      ).rejects.toThrow('NEXT_NOT_FOUND')
      prismaMock.user.findFirst.mockResolvedValue(null)
      await expect(
         OwnerPage({ params: Promise.resolve({ ownerId: 'o1' }) })
      ).rejects.toThrow('NEXT_NOT_FOUND')
      prismaMock.user.findFirst.mockResolvedValue(owner)
      render(await OwnerPage({ params: Promise.resolve({ ownerId: 'o1' }) }))
      expect(screen.getByLabelText('ایمیل')).toHaveValue('owner@example.com')
   })
   it('updates own profile and sends a reset email', async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response('{}'))
      vi.stubGlobal('fetch', fetchMock)
      render(<OwnerForm owner={owner} />)
      fireEvent.change(screen.getByLabelText('نام و نام خانوادگی'), {
         target: { value: 'نام تازه' },
      })
      fireEvent.change(screen.getByLabelText('شماره تماس'), {
         target: { value: '0912' },
      })
      fireEvent.change(screen.getByLabelText('ایمیل'), {
         target: { value: 'new@example.com' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))
      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith('اطلاعات مدیر ذخیره شد.')
      })
      expect(fetchMock.mock.calls[0][0]).toBe('/api/admin/owners/o1')
      fireEvent.click(
         screen.getByRole('button', { name: 'ارسال ایمیل بازنشانی رمز' })
      )
      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith(
            'ایمیل بازنشانی رمز ارسال شد.'
         )
      })
      expect(fetchMock.mock.calls[1][0]).toBe(
         '/api/admin/owners/o1/reset-password'
      )
   })
   it('submits an empty optional name as null', async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response('{}'))
      vi.stubGlobal('fetch', fetchMock)
      render(<OwnerForm owner={{ ...owner, name: null }} />)
      fireEvent.click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))
      await waitFor(() => {
         expect(toast.success).toHaveBeenCalled()
      })
      expect(JSON.parse(fetchMock.mock.calls[0][1].body).name).toBeNull()
   })
   it('reports save and send failures', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn().mockResolvedValue(new Response('{}', { status: 500 }))
      )
      render(<OwnerForm owner={owner} />)
      fireEvent.click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))
      await waitFor(() => {
         expect(toast.error).toHaveBeenCalled()
      })
      fireEvent.click(
         screen.getByRole('button', { name: 'ارسال ایمیل بازنشانی رمز' })
      )
      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'ارسال ایمیل بازنشانی انجام نشد.'
         )
      })
   })
})

describe('reset page', () => {
   it('takes the token from fragment and submits new password', async () => {
      globalThis.history.replaceState(
         null,
         '',
         '/admin/login/reset-password#' + 'a'.repeat(64)
      )
      const fetchMock = vi.fn().mockResolvedValue(new Response('{}'))
      vi.stubGlobal('fetch', fetchMock)
      render(
         <StrictMode>
            <ResetPasswordPage />
         </StrictMode>
      )
      expect(globalThis.location.hash).toBe('')
      fireEvent.change(screen.getByLabelText('رمز عبور جدید'), {
         target: { value: 'long-password-123' },
      })
      fireEvent.change(screen.getByLabelText('تکرار رمز عبور'), {
         target: { value: 'long-password-123' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'ذخیره رمز جدید' }))
      expect(await screen.findByRole('status')).toHaveTextContent(
         'رمز عبور تغییر کرد'
      )
      expect(JSON.parse(fetchMock.mock.calls[0][1].body).token).toBe(
         'a'.repeat(64)
      )
   })
   it('shows failure when redemption fails', async () => {
      globalThis.history.replaceState(
         null,
         '',
         '/admin/login/reset-password#' + 'b'.repeat(64)
      )
      vi.stubGlobal(
         'fetch',
         vi.fn().mockResolvedValue(new Response('{}', { status: 400 }))
      )
      render(<ResetPasswordPage />)
      fireEvent.change(screen.getByLabelText('رمز عبور جدید'), {
         target: { value: 'long-password-123' },
      })
      fireEvent.change(screen.getByLabelText('تکرار رمز عبور'), {
         target: { value: 'long-password-123' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'ذخیره رمز جدید' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(
         'بازنشانی انجام نشد'
      )
   })
})

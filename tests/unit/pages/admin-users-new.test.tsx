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
}
const customer = {
   id: 'u1',
   email: 'user@example.com',
   name: 'مشتری',
   phone: null,
   createdAt: new Date('2026-01-01'),
   _count: { orders: 3 },
}
beforeEach(() => {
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
   it('merges owner and customer accounts in date order and links only the current owner', async () => {
      prismaMock.user.count.mockResolvedValue(1)
      prismaMock.owner.count.mockResolvedValue(1)
      prismaMock.user.findMany.mockResolvedValue([customer])
      prismaMock.owner.findMany.mockResolvedValue([owner])
      render(await UsersPage())
      expect(screen.getByText('کاربران (۲)')).toBeInTheDocument()
      expect(screen.getAllByText('مدیر').length).toBeGreaterThan(0)
      expect(
         screen.getAllByRole('link', { name: 'ویرایش' })[0]
      ).toHaveAttribute('href', '/admin/users/owners/o1')
      expect(
         screen.getAllByRole('link', { name: '۳ سفارش' })[0]
      ).toHaveAttribute('href', '/admin/orders?userId=u1')
      expect(prismaMock.owner.findMany).toHaveBeenCalledWith(
         expect.objectContaining({
            select: expect.not.objectContaining({ passwordHash: true }),
         })
      )
   })
   it('prevents editing a different owner', async () => {
      prismaMock.user.count.mockResolvedValue(0)
      prismaMock.owner.count.mockResolvedValue(1)
      prismaMock.owner.findMany.mockResolvedValue([{ ...owner, id: 'o2' }])
      render(
         await UsersPage({ searchParams: Promise.resolve({ type: 'owner' }) })
      )
      expect(
         screen.getAllByText('ویرایش فقط برای حساب خودتان امکان‌پذیر است.')
            .length
      ).toBeGreaterThan(0)
      expect(
         screen.queryByRole('link', { name: 'ویرایش' })
      ).not.toBeInTheDocument()
   })
   it('restricts the customer filter and handles equal timestamps and IDs', async () => {
      prismaMock.user.count.mockResolvedValue(1)
      prismaMock.owner.count.mockResolvedValue(1)
      prismaMock.user.findMany.mockResolvedValue([
         { ...customer, id: 'same', createdAt: new Date('2026-01-02') },
      ])
      prismaMock.owner.findMany.mockResolvedValue([{ ...owner, id: 'same' }])
      render(await UsersPage())
      expect(screen.getAllByText('مشتری').length).toBeGreaterThan(0)
   })
   it('shows a filtered empty state for customer-only queries', async () => {
      prismaMock.user.count.mockResolvedValue(0)
      prismaMock.owner.count.mockResolvedValue(0)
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
                  canEdit: true,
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
      fireEvent.change(screen.getByLabelText('نوع حساب'), {
         target: { value: 'owner' },
      })
      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/users?q=ali&type=owner'
      )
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
      prismaMock.owner.findUnique.mockResolvedValue(null)
      await expect(
         OwnerPage({ params: Promise.resolve({ ownerId: 'o1' }) })
      ).rejects.toThrow('NEXT_NOT_FOUND')
      prismaMock.owner.findUnique.mockResolvedValue(owner)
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

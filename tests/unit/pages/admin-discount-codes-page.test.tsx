import DiscountCodesPage from '@/app/admin/(dashboard)/codes/page'
import { render, screen } from '@testing-library/react'

import { prismaMock } from '../support/db'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return {
      ...actual,
      ...navigation,
      usePathname: () => '/admin/codes',
   }
})

const NOW = Date.now()
const day = 24 * 60 * 60 * 1000
const past = (days: number) => new Date(NOW - days * day)
const future = (days: number) => new Date(NOW + days * day)

const makeCode = (id: string, overrides: Record<string, unknown> = {}) => ({
   id,
   code: `CODE${id.toUpperCase()}`,
   description: null,
   percent: 10,
   stock: 5,
   maxDiscountAmount: 100_000,
   minOrderAmount: 0,
   maxUsesPerUser: 1,
   startDate: past(2),
   endDate: future(10),
   createdAt: past(2),
   _count: { order: 0 },
   ...overrides,
})

const active = makeCode('a1', { code: 'WINTER20', percent: 20, stock: 15 })
const used = makeCode('c2', { code: 'USED10', percent: 10, _count: { order: 2 } })
const expired = makeCode('c3', {
   code: 'OLD30',
   percent: 30,
   startDate: past(60),
   endDate: past(1),
})
const upcoming = makeCode('c4', {
   code: 'SOON5',
   percent: 5,
   startDate: future(3),
   endDate: future(30),
})

describe('admin discount codes page', () => {
   it('shows the fresh empty state when no codes exist', async () => {
      prismaMock.discountCode.findMany.mockResolvedValue([])
      prismaMock.discountCode.count.mockResolvedValue(0)

      render(await DiscountCodesPage())

      expect(screen.getByText('کدهای تخفیف (۰)')).toBeInTheDocument()
      expect(screen.getByText('هنوز کد تخفیفی ثبت نشده')).toBeInTheDocument()
   })

   it('renders the rows with status pills and keeps the counter in the header', async () => {
      prismaMock.discountCode.findMany.mockResolvedValue([
         active,
         used,
         expired,
         upcoming,
      ])
      prismaMock.discountCode.count.mockResolvedValue(4)

      render(await DiscountCodesPage())

      expect(screen.getByText('کدهای تخفیف (۴)')).toBeInTheDocument()
      expect(screen.getAllByText('WINTER20').length).toBeGreaterThan(0)
      expect(screen.getAllByText('USED10').length).toBeGreaterThan(0)
      expect(screen.getAllByText('فعال').length).toBeGreaterThanOrEqual(3)
      expect(screen.getAllByText('منقضی‌شده').length).toBeGreaterThanOrEqual(2)
      expect(screen.getAllByText('در انتظار شروع').length).toBeGreaterThanOrEqual(2)
   })

   it('paginates with the orders-style footer', async () => {
      const many = Array.from({ length: 12 }, (_, index) =>
         makeCode(`p${index + 1}`, { code: `PAGE${String(index + 1).padStart(2, '0')}` })
      )

      prismaMock.discountCode.findMany.mockResolvedValue(many)
      prismaMock.discountCode.count.mockResolvedValue(13)

      render(await DiscountCodesPage({ searchParams: Promise.resolve({}) }))

      expect(screen.getByText('کدهای تخفیف (۱۳)')).toBeInTheDocument()
      expect(screen.getByText('صفحه ۱ از ۲')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'بعدی' })).toHaveAttribute(
         'href',
         '/admin/codes?page=2'
      )
   })

   it('links back to the previous page on page 2', async () => {
      prismaMock.discountCode.findMany.mockResolvedValue([active])
      prismaMock.discountCode.count.mockResolvedValue(13)

      render(
         await DiscountCodesPage({
            searchParams: Promise.resolve({ page: '2' }),
         })
      )

      expect(screen.getByText('صفحه ۲ از ۲')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'قبلی' })).toHaveAttribute(
         'href',
         '/admin/codes?page=1'
      )
      expect(
         screen.queryByRole('link', { name: 'بعدی' })
      ).not.toBeInTheDocument()
   })

   it('passes the URL filters to prisma (q + status + sort)', async () => {
      prismaMock.discountCode.findMany.mockResolvedValue([active])
      prismaMock.discountCode.count.mockResolvedValue(1)

      render(
         await DiscountCodesPage({
            searchParams: Promise.resolve({
               q: 'winter',
               status: 'active',
               sort: 'percent_desc',
            }),
         })
      )

      const args = prismaMock.discountCode.findMany.mock.calls[0][0] as {
         where: { OR?: unknown[] }
         orderBy: unknown
      }

      expect(args.where.OR).toEqual([
         { code: { contains: 'winter', mode: 'insensitive' } },
         { description: { contains: 'winter', mode: 'insensitive' } },
      ])
      expect(args.orderBy).toEqual([
         { percent: 'desc' },
         { createdAt: 'desc' },
      ])
   })

   it('offers a filter reset when nothing matches', async () => {
      prismaMock.discountCode.findMany.mockResolvedValue([])
      prismaMock.discountCode.count.mockResolvedValue(0)

      render(
         await DiscountCodesPage({
            searchParams: Promise.resolve({ q: 'zzz' }),
         })
      )

      expect(screen.getByText('کدی پیدا نشد')).toBeInTheDocument()
      expect(
         screen.getByRole('link', { name: /پاک‌کردن فیلترها/ })
      ).toHaveAttribute('href', '/admin/codes')
   })
})

import BannersPage from '@/app/admin/(dashboard)/banners/page'
import { render, screen } from '@testing-library/react'

import { prismaMock } from '../support/db'
import { routerMock } from '../support/navigation'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/navigation', async () => {
   const nav = await import('../support/navigation')
   return {
      ...nav,
      useRouter: () => routerMock,
      useSearchParams: () => new URLSearchParams(),
   }
})

describe('banner server list', () => {
   it('queries filters and pagination on the server and retains URL state in links', async () => {
      prismaMock.banner.count
         .mockResolvedValueOnce(30)
         .mockResolvedValueOnce(20)
         .mockResolvedValueOnce(10)
         .mockResolvedValueOnce(26)
      prismaMock.banner.findMany.mockResolvedValue([])
      prismaMock.category.findMany.mockResolvedValue([])
      render(
         await BannersPage({
            searchParams: Promise.resolve({
               q: 'sale',
               status: 'active',
               category: 'c1',
               page: '2',
            }),
         })
      )
      expect(prismaMock.banner.findMany).toHaveBeenCalledWith(
         expect.objectContaining({
            where: {
               label: { contains: 'sale', mode: 'insensitive' },
               isActive: true,
               categories: { some: { id: 'c1' } },
            },
            skip: 12,
            take: 12,
         })
      )
      expect(screen.getByText('صفحه ۲ از ۳')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'قبلی' })).toHaveAttribute(
         'href',
         '/admin/banners?q=sale&status=active&category=c1&page=1'
      )
      expect(screen.getByRole('link', { name: 'بعدی' })).toHaveAttribute(
         'href',
         '/admin/banners?q=sale&status=active&category=c1&page=3'
      )
      expect(
         screen.getByText(/بنری با این فیلترها پیدا نشد/)
      ).toBeInTheDocument()
      expect(
         screen.getByRole('link', { name: 'افزودن بنر جدید' })
      ).toHaveAttribute('href', '/admin/banners/new')
   })
})

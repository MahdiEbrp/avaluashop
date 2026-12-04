import BannerPage from '@/app/admin/(dashboard)/banners/[bannerId]/page'
import NewBannerPage from '@/app/admin/(dashboard)/banners/new/page'
import BrandPage from '@/app/admin/(dashboard)/brands/[brandId]/page'
import NewBrandPage from '@/app/admin/(dashboard)/brands/new/page'
import CategoryPage from '@/app/admin/(dashboard)/categories/[categoryId]/page'
import NewCodePage from '@/app/admin/(dashboard)/codes/new/page'
import ProductPage from '@/app/admin/(dashboard)/products/[productId]/page'
import NewProductPage from '@/app/admin/(dashboard)/products/new/page'
import EditShippingPage from '@/app/admin/(dashboard)/shipping/[methodId]/page'
import NewShippingPage from '@/app/admin/(dashboard)/shipping/new/page'
import { render, screen } from '@testing-library/react'

import { prismaMock } from '../support/db'
import { notFound } from '../support/navigation'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/cache', () => import('../support/cache'))

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return {
      ...actual,
      ...navigation,
   }
})

beforeEach(() => {
   vi.spyOn(console, 'error').mockImplementation(() => {
      /* noop */
   })
})

describe('admin detail pages answer a missing row with a 404', () => {
   it('banners/[bannerId]', async () => {
      prismaMock.banner.findUnique.mockResolvedValue(null)
      prismaMock.category.findMany.mockResolvedValue([])
      notFound.mockClear()

      await expect(
         BannerPage({ params: Promise.resolve({ bannerId: 'gone' }) })
      ).rejects.toThrow('NEXT_NOT_FOUND')

      expect(notFound).toHaveBeenCalled()
   })

   it('brands/[brandId]', async () => {
      prismaMock.brand.findUnique.mockResolvedValue(null)
      notFound.mockClear()

      await expect(
         BrandPage({ params: Promise.resolve({ brandId: 'gone' }) })
      ).rejects.toThrow('NEXT_NOT_FOUND')

      expect(notFound).toHaveBeenCalled()
   })

   it('categories/[categoryId]', async () => {
      prismaMock.category.findUnique.mockResolvedValue(null)
      prismaMock.category.findMany.mockResolvedValue([])
      notFound.mockClear()

      await expect(
         CategoryPage({ params: Promise.resolve({ categoryId: 'gone' }) })
      ).rejects.toThrow('NEXT_NOT_FOUND')

      expect(notFound).toHaveBeenCalled()
   })

   it('shipping/[methodId] rejects missing and carrier-calculated methods', async () => {
      prismaMock.shippingMethod.findUnique
         .mockResolvedValueOnce(null)
         .mockResolvedValueOnce({ type: 'CarrierCalculated' })
      await expect(
         EditShippingPage({ params: Promise.resolve({ methodId: 'gone' }) })
      ).rejects.toThrow('NEXT_NOT_FOUND')
      await expect(
         EditShippingPage({ params: Promise.resolve({ methodId: 'carrier' }) })
      ).rejects.toThrow('NEXT_NOT_FOUND')
   })

   it('shipping/[methodId] renders the editable method', async () => {
      prismaMock.shippingMethod.findUnique.mockResolvedValue({
         id: 'sm1',
         code: 'post',
         title: 'پست',
         description: null,
         type: 'FlatRate',
         amount: 10,
         freeAbove: null,
         sortOrder: 0,
         allowedCities: [],
      })
      render(
         await EditShippingPage({
            params: Promise.resolve({ methodId: 'sm1' }),
         })
      )
      expect(prismaMock.shippingMethod.findUnique).toHaveBeenCalledWith(
         expect.objectContaining({ where: { id: 'sm1' } })
      )
      expect(
         screen.getByRole('heading', { name: 'ویرایش روش ارسال' })
      ).toBeInTheDocument()
      expect(screen.getByLabelText('عنوان نمایشی')).toHaveValue('پست')
   })

   it('products/[productId]', async () => {
      prismaMock.product.findUnique.mockResolvedValue(null)
      prismaMock.category.findMany.mockResolvedValue([])
      prismaMock.brand.findMany.mockResolvedValue([])
      notFound.mockClear()

      await expect(
         ProductPage({ params: Promise.resolve({ productId: 'gone' }) })
      ).rejects.toThrow('NEXT_NOT_FOUND')

      expect(notFound).toHaveBeenCalled()
   })
})

describe('admin create pages', () => {
   it('banners/new renders the create form', async () => {
      prismaMock.category.findMany.mockResolvedValue([
         { id: 'c1', title: 'Shoes', parentId: null },
      ])

      render(await NewBannerPage())

      expect(
         screen.getByRole('heading', { name: 'ایجاد بنر' })
      ).toBeInTheDocument()
   })

   it('brands/new renders the create form', () => {
      render(<NewBrandPage />)

      expect(
         screen.getByRole('heading', { name: 'ایجاد برند' })
      ).toBeInTheDocument()
   })

   it('shipping/new renders the create form', () => {
      render(<NewShippingPage />)
      expect(
         screen.getByRole('heading', { name: 'افزودن روش ارسال' })
      ).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'انصراف' })).toHaveAttribute(
         'href',
         '/admin/shipping'
      )
   })

   it('codes/new renders the create form', () => {
      render(<NewCodePage />)

      expect(
         screen.getByRole('heading', { name: 'افزودن کد تخفیف' })
      ).toBeInTheDocument()
   })

   it('products/new renders the wizard', async () => {
      prismaMock.category.findMany.mockResolvedValue([])
      prismaMock.brand.findMany.mockResolvedValue([])

      render(await NewProductPage())

      expect(screen.getByText('ایجاد محصول')).toBeInTheDocument()
   })
})

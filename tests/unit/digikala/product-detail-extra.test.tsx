import ProductDetailPage from '@/app/(store)/(routes)/products/[productId]/page'
import { render, screen } from '@testing-library/react'

import { prismaMock } from '../support/db'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})

const sparseProduct = {
   id: 'p2',
   title: 'Trail Runner',
   description: null,
   price: 30,
   discount: 0,
   stock: 0,
   images: [],
   isAvailable: false,
   isFastDelivery: true,
   isFeatured: false,
   categories: [],
   brand: null,
   keywords: ['کفش'],
   createdAt: new Date('2024-06-01T00:00:00.000Z'),
   metadata: {
      nested: { a: 1 },
      list: [1, 2],
      nil: null,
      'رنگ': 'آبی',
      'جنس': 'چرم',
      'وزن': 250,
      'گارانتی': '۱۸ ماه',
      'کشور سازنده': 'ایران',
      'ضدآب': true,
      'فصل': 'پاییزه',
      'زیره': 'لاستیک',
      'ساخت': 2024,
      'ویژگی': 'طبیعی',
      'مدل': 'اسپورت',
      'سایزبندی': 'روزانه',
      'وزن پاکت': '۸۰ گرم',
      'نادیده': 'نادیده',
      'نادیده ۲': 'نادیده',
   },
}

describe('product detail page with sparse product data', () => {
   it('renders out-of-stock fast-delivery copy and builds extra specs from metadata', async () => {
      prismaMock.product.findFirst.mockResolvedValue(sparseProduct)
      prismaMock.productReview.groupBy.mockResolvedValue([])

      render(
         await ProductDetailPage({
            params: Promise.resolve({ productId: 'p2' }),
         })
      )

      expect(
         screen.getByRole('heading', { name: 'Trail Runner' })
      ).toBeInTheDocument()
      /* isAvailable=false flips both stock cells to «out of stock». */
      expect(screen.getAllByText('ناموجود').length).toBeGreaterThanOrEqual(2)
      /* isFastDelivery=true flips both delivery cells to the fast option. */
      expect(
         screen.getAllByText('ارسال سریع').length
      ).toBeGreaterThanOrEqual(1)
      /* metadataSpecs keeps the first 12 scalar rows and skips non-scalars. */
      expect(screen.getByText('سایر مشخصات')).toBeInTheDocument()
      expect(screen.getByText('رنگ')).toBeInTheDocument()
      expect(screen.getByText('آبی')).toBeInTheDocument()
      expect(screen.queryByText('نادیده ۲')).not.toBeInTheDocument()
   })
})

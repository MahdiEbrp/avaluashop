import ProductDetailPage from '@/app/(store)/(routes)/products/[productId]/page'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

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
   options: [],
   variants: [],
   attributeValues: [],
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

/* A variant product with one attribute: the page must render the picker,
   the attribute-driven spec groups, and suppress the legacy metadata group. */
const variantProduct = {
   id: 'p9',
   title: 'گوشی آوالونا',
   description: 'توضیح کوتاه',
   price: 1000,
   discount: 0,
   stock: 40,
   images: ['/phone.png'],
   isAvailable: true,
   isFastDelivery: true,
   isFeatured: false,
   categories: [],
   brand: null,
   keywords: ['گوشی'],
   createdAt: new Date('2024-06-01T00:00:00.000Z'),
   metadata: { 'سایر': 'داده' },
   options: [
      {
         id: 'opt-color',
         productId: 'p9',
         title: 'رنگ',
         sortOrder: 0,
         values: [
            {
               id: 'val-red',
               optionId: 'opt-color',
               value: 'قرمز',
               colorCode: '#f00',
               sortOrder: 0,
            },
            {
               id: 'val-blue',
               optionId: 'opt-color',
               value: 'آبی',
               colorCode: null,
               sortOrder: 1,
            },
         ],
      },
   ],
   variants: [
      {
         id: 'var-1',
         productId: 'p9',
         sku: null,
         price: null,
         discount: null,
         stock: 3,
         image: null,
         isAvailable: true,
         sortOrder: 0,
         optionValues: [
            {
               variantId: 'var-1',
               optionValueId: 'val-red',
               optionValue: {
                  id: 'val-red',
                  optionId: 'opt-color',
                  value: 'قرمز',
                  colorCode: '#f00',
                  sortOrder: 0,
                  option: { id: 'opt-color', productId: 'p9', title: 'رنگ', sortOrder: 0 },
               },
            },
         ],
      },
      {
         id: 'var-2',
         productId: 'p9',
         sku: null,
         price: 1200,
         discount: null,
         stock: 1,
         image: '/var-2.png',
         isAvailable: true,
         sortOrder: 1,
         optionValues: [
            {
               variantId: 'var-2',
               optionValueId: 'val-blue',
               optionValue: {
                  id: 'val-blue',
                  optionId: 'opt-color',
                  value: 'آبی',
                  colorCode: null,
                  sortOrder: 1,
                  option: { id: 'opt-color', productId: 'p9', title: 'رنگ', sortOrder: 0 },
               },
            },
         ],
      },
   ],
   attributeValues: [
      {
         id: 'av1',
         productId: 'p9',
         definitionId: 'def-weight',
         valueText: null,
         valueNumber: 250,
         valueBoolean: null,
         valueDate: null,
         optionId: null,
         option: null,
         definition: {
            id: 'def-weight',
            name: 'وزن',
            key: 'weight',
            type: 'NUMBER',
            unit: 'گرم',
            isFilterable: false,
            isRequired: false,
            isActive: true,
            showOnProductPage: true,
            createdAt: new Date('2024-01-01T00:00:00.000Z'),
            updatedAt: new Date('2024-01-01T00:00:00.000Z'),
         },
         createdAt: new Date('2024-06-01T00:00:00.000Z'),
      },
   ],
}

describe('product detail page with variants and attributes', () => {
   it('renders the picker and attribute spec groups, hiding the metadata fallback', async () => {
      prismaMock.product.findFirst.mockResolvedValue(variantProduct)
      prismaMock.productReview.groupBy.mockResolvedValue([])

      render(
         await ProductDetailPage({
            params: Promise.resolve({ productId: 'p9' }),
         })
      )

      /* The picker axes come from `options` (color swatches here). */
      expect(screen.getByRole('radio', { name: 'قرمز' })).toBeInTheDocument()
      expect(screen.getByRole('radio', { name: 'آبی' })).toBeInTheDocument()
      /* «وزن» appears exactly once now. It used to appear twice — once as a
         section heading and once as the only row inside that section — because
         every attribute became a section of its own. An ungrouped attribute
         lands in «سایر مشخصات» instead, with no heading of its own. */
      expect(screen.getAllByText('وزن')).toHaveLength(1)
      expect(screen.getByText('250 گرم')).toBeInTheDocument()
      expect(screen.getByText('سایر مشخصات')).toBeInTheDocument()
      /* The legacy metadata fallback stays away while attributes exist; the
         section above is the attribute one, not `metadataSpecs`. */
      expect(screen.queryByText('ساخت ویتنام')).not.toBeInTheDocument()
      /* Until a pick, the notice asks for one. */
      expect(
         screen.getByText(/برای دیدن قیمت و موجودی دقیق/)
      ).toBeInTheDocument()
   })

   it('resolves the picked variant into its own price and stock warning', async () => {
      const user = userEvent.setup()
      prismaMock.product.findFirst.mockResolvedValue(variantProduct)
      prismaMock.productReview.groupBy.mockResolvedValue([])

      render(
         await ProductDetailPage({
            params: Promise.resolve({ productId: 'p9' }),
         })
      )

      await user.click(screen.getByRole('radio', { name: 'آبی' }))

      /* var-2 carries ۱۲۰۰ and a single unit left. */
      expect(
         screen.queryByText(/برای دیدن قیمت و موجودی دقیق/)
      ).not.toBeInTheDocument()
      expect(
         screen.getByText('فقط ۱ عدد باقی مانده است')
      ).toBeInTheDocument()
      expect(screen.getAllByText('۱٬۲۰۰').length).toBeGreaterThanOrEqual(2)
   })
})

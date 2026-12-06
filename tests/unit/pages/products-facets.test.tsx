import ProductsPage from '@/app/(store)/(routes)/products/page'
import { FILTERABLE_FACET_TYPES } from '@/lib/product-filters'
import { render, screen } from '@testing-library/react'

import { prismaMock } from '../support/db'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/navigation', () => import('../support/navigation'))

const BLACK_OPTION = {
   id: 'opt-black',
   value: 'black',
   label: 'مشکی',
   colorCode: null,
}

const BLUE_OPTION = {
   id: 'opt-blue',
   value: 'blue',
   label: 'آبی',
   colorCode: '#0000ff',
}

function rangRow(
   productId: string,
   option: typeof BLACK_OPTION | typeof BLUE_OPTION
) {
   return {
      productId,
      valueBoolean: null,
      definition: { id: 'def-rang', key: 'rang', name: 'رنگ', type: 'SINGLE_SELECT' },
      option,
   }
}

function booleanRow(productId: string, value: boolean) {
   return {
      productId,
      valueBoolean: value,
      definition: {
         id: 'def-sazande',
         key: 'sazande',
         name: 'سازنده',
         type: 'BOOLEAN',
      },
      option: null,
   }
}

describe('storefront attribute facets', () => {
   it('hides the facet section when no filterable definitions exist', async () => {
      prismaMock.product.count.mockResolvedValue(1)
      prismaMock.product.findMany.mockResolvedValue([])

      render(await ProductsPage({ searchParams: Promise.resolve({}) }))

      expect(
         screen.queryByRole('heading', { name: 'فیلتر مشخصات' })
      ).not.toBeInTheDocument()
      expect(prismaMock.productAttributeValue.findMany).not.toHaveBeenCalled()
   })

   it('scopes facet definitions to the selected category', async () => {
      prismaMock.product.count.mockResolvedValue(0)
      prismaMock.product.findMany.mockResolvedValue([])

      render(
         await ProductsPage({
            searchParams: Promise.resolve({ category: 'کیف زنانه' }),
         })
      )

      expect(prismaMock.attributeDefinition.findMany).toHaveBeenCalledWith({
         where: {
            isFilterable: true,
            isActive: true,
            type: { in: [...FILTERABLE_FACET_TYPES] },
            categories: { some: { category: { title: 'کیف زنانه' } } },
         },
         select: { id: true },
      })
   })

   it('renders chips with Persian counts that toggle without dropping filters or page', async () => {
      prismaMock.product.count.mockResolvedValue(12)
      prismaMock.product.findMany.mockResolvedValue([])
      prismaMock.attributeDefinition.findMany.mockResolvedValue([
         { id: 'def-rang' },
      ])
      prismaMock.productAttributeValue.findMany.mockResolvedValue([
         rangRow('p1', BLACK_OPTION),
         rangRow('p2', BLACK_OPTION),
         rangRow('p1', BLUE_OPTION),
      ])

      render(
         await ProductsPage({
            searchParams: Promise.resolve({ q: 'کیف', page: '2' }),
         })
      )

      const black = screen.getByRole('link', { name: /مشکی/ })
      expect(black).toHaveAttribute(
         'href',
         expect.stringContaining('attr.rang=black')
      )
      expect(black.getAttribute('href')).toContain('q=')
      expect(black.getAttribute('href')).not.toContain('page=')
      const blue = screen.getByRole('link', { name: /آبی/ })
      expect(blue).toHaveAttribute('href', expect.stringContaining('attr.rang=blue'))
      // Unique-product counts in Persian digits: two products carry مشکی.
      expect(black).toHaveTextContent('۲')
      expect(blue).toHaveTextContent('۱')
      // Nothing is selected yet, so there is no «حذف فیلترها» link or hidden
      // attribute input in the search form.
      expect(
         screen.queryByRole('link', { name: 'حذف فیلترها' })
      ).not.toBeInTheDocument()
      expect(document.querySelectorAll('input[name^="attr."]')).toHaveLength(0)
   })

   it('marks the selected chip, links «حذف فیلترها» back to the base listing and filters products', async () => {
      prismaMock.product.count.mockResolvedValue(25)
      prismaMock.product.findMany.mockResolvedValue([])
      prismaMock.attributeDefinition.findMany.mockResolvedValue([
         { id: 'def-rang' },
      ])
      prismaMock.productAttributeValue.findMany.mockResolvedValue([
         rangRow('p1', BLACK_OPTION),
         rangRow('p2', BLACK_OPTION),
         rangRow('p1', BLUE_OPTION),
      ])

      render(
         await ProductsPage({
            searchParams: Promise.resolve({ q: 'کیف', 'attr.rang': 'black' }),
         })
      )

      expect(prismaMock.product.count).toHaveBeenCalledWith({
         where: expect.objectContaining({
            status: 'PUBLISHED',
            AND: [
               {
                  attributeValues: {
                     some: {
                        definitionId: 'def-rang',
                        option: { value: { in: ['black'] } },
                     },
                  },
               },
            ],
         }),
      })
      // Tapping the selected chip removes it, which lands on the base query…
      const clear = screen.getByRole('link', { name: 'حذف فیلترها' })
      expect(clear).toHaveAttribute(
         'href',
         `/products?q=${encodeURIComponent('کیف')}`
      )
      expect(screen.getByRole('link', { name: /مشکی/ })).toHaveAttribute(
         'href',
         clear.getAttribute('href')
      )
      // …and the search form round-trips the selection via a hidden input.
      expect(document.querySelector('input[name="attr.rang"]')).toHaveAttribute(
         'value',
         'black'
      )
      // Pagination keeps the attribute selection.
      expect(screen.getByRole('link', { name: 'بعدی' })).toHaveAttribute(
         'href',
         expect.stringContaining('attr.rang=black')
      )
   })

   it('renders boolean facets as دارد/ندارد and queries with an OR clause', async () => {
      prismaMock.product.count.mockResolvedValue(3)
      prismaMock.product.findMany.mockResolvedValue([])
      prismaMock.attributeDefinition.findMany.mockResolvedValue([
         { id: 'def-sazande' },
      ])
      prismaMock.productAttributeValue.findMany.mockResolvedValue([
         booleanRow('p1', true),
         booleanRow('p2', true),
         booleanRow('p3', false),
      ])

      render(
         await ProductsPage({
            searchParams: Promise.resolve({ 'attr.sazande': 'true' }),
         })
      )

      expect(prismaMock.product.count).toHaveBeenCalledWith({
         where: expect.objectContaining({
            AND: [
               {
                  attributeValues: {
                     some: {
                        definitionId: 'def-sazande',
                        OR: [{ valueBoolean: true }],
                     },
                  },
               },
            ],
         }),
      })
      // «دارد» is selected, so removing it empties the query → /products.
      expect(screen.getByRole('link', { name: 'دارد۲' })).toHaveAttribute(
         'href',
         '/products'
      )
      expect(screen.getByRole('link', { name: 'ندارد۱' })).toHaveAttribute(
         'href',
         expect.stringContaining('attr.sazande=false')
      )
      expect(
         screen.getByRole('link', { name: 'حذف فیلترها' })
      ).toHaveAttribute('href', '/products')
   })

   it('shows the no-results copy when only attributes are selected', async () => {
      prismaMock.product.count.mockResolvedValue(0)
      prismaMock.product.findMany.mockResolvedValue([])

      render(
         await ProductsPage({
            searchParams: Promise.resolve({ 'attr.rang': 'black' }),
         })
      )

      expect(screen.getByText('محصولی پیدا نشد')).toBeInTheDocument()
   })
})
const RAM_DEFINITION = {
   id: 'def-ram',
   key: 'ram',
   name: 'حافظه',
   unit: 'گیگابایت',
}

function numericRow(productId: string, valueNumber: number) {
   return {
      productId,
      valueNumber,
      definition: RAM_DEFINITION,
   }
}

/**
 * The page fires two `attributeDefinition.findMany` calls (chip facets, then
 * NUMBER ranges) and their results differ in shape, so each test answers them
 * in order with `mockResolvedValueOnce`.
 */
function mockDefinitions(chipIds: string[], numeric: typeof RAM_DEFINITION[]) {
   prismaMock.attributeDefinition.findMany
      .mockResolvedValueOnce(chipIds.map((id) => ({ id })))
      .mockResolvedValueOnce(numeric)
}

describe('storefront numeric range facets', () => {
   it('renders a range control with Persian bounds and its unit', async () => {
      prismaMock.product.count.mockResolvedValue(3)
      prismaMock.product.findMany.mockResolvedValue([])
      mockDefinitions([], [RAM_DEFINITION])
      prismaMock.productAttributeValue.findMany.mockResolvedValue([
         numericRow('p1', 128),
         numericRow('p2', 512),
      ])

      render(await ProductsPage({ searchParams: Promise.resolve({}) }))

      expect(
         screen.getByRole('heading', { name: 'فیلتر بازه' })
      ).toBeInTheDocument()
      // Bounds are shown so a user never types a value the shop cannot hold.
      expect(screen.getByText('۱۲۸ – ۵۱۲ گیگابایت')).toBeInTheDocument()
      expect(screen.getByLabelText('از حافظه')).toHaveValue('')
      expect(screen.getByLabelText('تا حافظه')).toHaveValue('')
      expect(
         screen.getByRole('button', { name: 'اعمال بازه' })
      ).toBeInTheDocument()
   })

   it('prefills the inputs from the URL and narrows the product query', async () => {
      prismaMock.product.count.mockResolvedValue(1)
      prismaMock.product.findMany.mockResolvedValue([])
      mockDefinitions([], [RAM_DEFINITION])
      prismaMock.productAttributeValue.findMany.mockResolvedValue([
         numericRow('p1', 128),
         numericRow('p2', 512),
         numericRow('p3', 256),
      ])

      render(
         await ProductsPage({
            searchParams: Promise.resolve({ min_ram: '200', max_ram: '400' }),
         })
      )

      expect(screen.getByLabelText('از حافظه')).toHaveValue('200')
      expect(screen.getByLabelText('تا حافظه')).toHaveValue('400')
      expect(prismaMock.product.count).toHaveBeenCalledWith({
         where: expect.objectContaining({
            AND: [
               {
                  attributeValues: {
                     some: {
                        definitionId: 'def-ram',
                        valueNumber: { gte: 200, lte: 400 },
                     },
                  },
               },
            ],
         }),
      })
      // The selection survives pagination and the search form.
      expect(
         document.querySelector('input[name="min_ram"]')
      ).toHaveAttribute('value', '200')
      expect(
         document.querySelector('input[name="max_ram"]')
      ).toHaveAttribute('value', '400')
   })

   it('reports a backwards range instead of pretending nothing matched', async () => {
      prismaMock.product.count.mockResolvedValue(5)
      prismaMock.product.findMany.mockResolvedValue([])
      mockDefinitions([], [RAM_DEFINITION])
      prismaMock.productAttributeValue.findMany.mockResolvedValue([
         numericRow('p1', 128),
         numericRow('p2', 512),
      ])

      render(
         await ProductsPage({
            searchParams: Promise.resolve({ min_ram: '400', max_ram: '200' }),
         })
      )

      expect(screen.getByRole('alert')).toHaveTextContent(
         'بازهٔ انتخابی نامعتبر است'
      )
      // The impossible range must not narrow the query: the count the page
      // shows is the real one, and the message explains why the controls look
      // ignored rather than leaving an unexplained empty list.
      expect(prismaMock.product.count).toHaveBeenCalledWith({
         where: expect.not.objectContaining({ AND: expect.anything() }),
      })
   })

   it('omits the section entirely when no NUMBER attribute is filterable', async () => {
      prismaMock.product.count.mockResolvedValue(1)
      prismaMock.product.findMany.mockResolvedValue([])
      mockDefinitions([], [])

      render(await ProductsPage({ searchParams: Promise.resolve({}) }))

      expect(
         screen.queryByRole('heading', { name: 'فیلتر بازه' })
      ).not.toBeInTheDocument()
      // Only the chip query ran; no NUMBER sweep of attribute values.
      expect(prismaMock.productAttributeValue.findMany).not.toHaveBeenCalled()
   })

   it('ignores a range for an attribute that is not on screen', async () => {
      prismaMock.product.count.mockResolvedValue(2)
      prismaMock.product.findMany.mockResolvedValue([])
      mockDefinitions([], [RAM_DEFINITION])
      prismaMock.productAttributeValue.findMany.mockResolvedValue([
         numericRow('p1', 128),
      ])

      render(
         await ProductsPage({
            searchParams: Promise.resolve({ min_unknown: '5' }),
         })
      )

      expect(prismaMock.product.count).toHaveBeenCalledWith({
         where: expect.not.objectContaining({ AND: expect.anything() }),
      })
   })
})

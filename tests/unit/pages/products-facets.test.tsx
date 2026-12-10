import ProductsPage from '@/app/(store)/(routes)/products/page'

import { render, screen, within } from '@testing-library/react'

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
      prismaMock.category.findFirst.mockResolvedValue({ id: 'cat-bags' })
      prismaMock.category.findMany.mockResolvedValue([
         { id: 'cat-bags', parentId: null },
      ])
      /* One link on the category: the resolver has to walk the tree and
         answer with ids, which is the path the facet scope is built from. */
      prismaMock.categoryAttribute.findMany.mockResolvedValue([
         {
            categoryId: 'cat-bags',
            attributeId: 'def-rang',
            attribute: {
               id: 'def-rang',
               name: 'رنگ',
               key: 'rang',
               type: 'SINGLE_SELECT',
               unit: null,
               isActive: true,
               isGlobal: false,
               isFilterable: true,
               isRequired: false,
               showOnProductPage: true,
               groupId: null,
            },
         },
      ])

      render(
         await ProductsPage({
            searchParams: Promise.resolve({ category: 'کیف زنانه' }),
         })
      )

      /* The scope comes from the resolver, not from `categories.some`: the
         category node, its ancestors' links and the globals. Stub all three so
         the test proves the resolver was consulted. */
      expect(prismaMock.category.findFirst).toHaveBeenCalledWith({
         where: { title: 'کیف زنانه' },
         select: { id: true },
      })
      expect(prismaMock.categoryAttribute.findMany).toHaveBeenCalled()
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

      /* The panel renders twice by design (mobile sheet + desktop sidebar);
         the sidebar is the one under test. */
      const panel = within(screen.getByTestId('listing-filters'))
      const black = panel.getByRole('link', { name: /مشکی/ })
      expect(black).toHaveAttribute(
         'href',
         expect.stringContaining('attr.rang=black')
      )
      expect(black.getAttribute('href')).toContain('q=')
      expect(black.getAttribute('href')).not.toContain('page=')
      const blue = panel.getByRole('link', { name: /آبی/ })
      expect(blue).toHaveAttribute('href', expect.stringContaining('attr.rang=blue'))
      // Unique-product counts in Persian digits: two products carry مشکی.
      expect(black).toHaveTextContent('۲')
      expect(blue).toHaveTextContent('۱')
      // Nothing is selected yet, so there is no «حذف فیلترها» link or hidden
      // attribute input in the search form.
      expect(
         panel.queryByRole('link', { name: 'حذف فیلترها' })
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
      const panel = within(screen.getByTestId('listing-filters'))
      const clear = panel.getByRole('link', { name: 'حذف فیلترها' })
      expect(clear).toHaveAttribute(
         'href',
         `/products?q=${encodeURIComponent('کیف')}`
      )
      /* Two links say «مشکی»: the removable summary chip and the facet chip.
         The facet chip is the one with `aria-pressed`. */
      expect(
         panel
            .getAllByRole('link', { name: /مشکی/ })
            .find((link) => link.hasAttribute('aria-pressed'))
      ).toHaveAttribute('href', clear.getAttribute('href'))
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
      const panel = within(screen.getByTestId('listing-filters'))
      expect(panel.getByRole('link', { name: 'دارد۲' })).toHaveAttribute(
         'href',
         '/products'
      )
      expect(panel.getByRole('link', { name: 'ندارد۱' })).toHaveAttribute(
         'href',
         expect.stringContaining('attr.sazande=false')
      )
      expect(
         panel.getByRole('link', { name: 'حذف فیلترها' })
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

      /* Rendered twice (mobile sheet + desktop sidebar); assert against the
         sidebar, which is the one visible on a wide screen. */
      const panel = within(screen.getByTestId('listing-filters'))
      expect(
         panel.getByRole('heading', { name: 'فیلتر بازه' })
      ).toBeInTheDocument()
      // Bounds are shown so a user never types a value the shop cannot hold.
      expect(panel.getByText('۱۲۸ – ۵۱۲ گیگابایت')).toBeInTheDocument()
      expect(panel.getByLabelText('از حافظه')).toHaveValue('')
      expect(panel.getByLabelText('تا حافظه')).toHaveValue('')
      expect(
         panel.getByRole('button', { name: 'اعمال بازه' })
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

      const panel = within(screen.getByTestId('listing-filters'))
      expect(panel.getByLabelText('از حافظه')).toHaveValue('200')
      expect(panel.getByLabelText('تا حافظه')).toHaveValue('400')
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

      /* One alert per rendered panel. */
      const alerts = screen.getAllByRole('alert')
      expect(alerts[0]).toHaveTextContent('بازهٔ انتخابی نامعتبر است')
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

   it('renders the cards and asks for their ratings in one query', async () => {
      /* A listing with rows is the only path that reaches the card render and
         the batched rating lookup — an empty page exercises neither. */
      prismaMock.product.count.mockResolvedValue(2)
      prismaMock.product.findMany.mockResolvedValue([
         {
            id: 'p1',
            title: 'کیف چرمی',
            description: 'کیف دستی',
            price: 1_200_000,
            discount: 200_000,
            stock: 4,
            images: ['/bag.png'],
            isAvailable: true,
            isFeatured: false,
            isFastDelivery: true,
            isPhysical: true,
            keywords: [],
            categories: [{ id: 'c1', title: 'کیف' }],
            brand: { id: 'b1', title: 'آوالو' },
            orders: [],
            brandId: 'b1',
            _count: { orders: 0 },
            createdAt: new Date('2026-01-02'),
         },
         {
            id: 'p2',
            title: 'کیف پارچه‌ای',
            description: 'کیف روزمره',
            price: 800_000,
            discount: 0,
            stock: 0,
            images: [],
            isAvailable: false,
            isFeatured: true,
            isFastDelivery: false,
            isPhysical: true,
            keywords: [],
            categories: [],
            brand: null,
            orders: [{}],
            brandId: null,
            _count: { orders: 3 },
            createdAt: new Date('2026-01-01'),
         },
      ])
      prismaMock.productReview.groupBy.mockResolvedValue([])

      render(await ProductsPage({ searchParams: Promise.resolve({}) }))

      expect(screen.getByText('کیف چرمی')).toBeInTheDocument()
      expect(screen.getByText('کیف پارچه‌ای')).toBeInTheDocument()
      /* One grouped query for the whole page, not one per card. */
      expect(prismaMock.productReview.groupBy).toHaveBeenCalledTimes(1)
      expect(prismaMock.productReview.groupBy.mock.calls[0][0].where).toEqual({
         productId: { in: ['p1', 'p2'] },
      })
   })

   it('narrows by brand and availability and repeats them in the filter form', async () => {
      prismaMock.product.count.mockResolvedValue(0)
      prismaMock.product.findMany.mockResolvedValue([])

      render(
         await ProductsPage({
            searchParams: Promise.resolve({
               brand: 'آوالو',
               isAvailable: 'true',
               /* Not a number: the page falls back to 1 rather than NaN. */
               page: 'abc',
            }),
         })
      )

      expect(prismaMock.product.findMany.mock.calls[0][0].where).toEqual(
         expect.objectContaining({
            isAvailable: true,
            brand: { is: { title: 'آوالو' } },
         })
      )
      expect(prismaMock.product.findMany.mock.calls[0][0].skip).toBe(0)
      /* The filter form has to carry both back, or applying a facet drops
         them from the URL. */
      expect(
         document.querySelector('input[name="brand"]')
      ).toHaveValue('آوالو')
      expect(
         document.querySelector('input[name="isAvailable"]')
      ).toHaveValue('true')
   })

   it('sorts by the most expensive first', async () => {
      prismaMock.product.count.mockResolvedValue(1)
      prismaMock.product.findMany.mockResolvedValue([])

      await ProductsPage({
         searchParams: Promise.resolve({ sort: 'most_expensive' }),
      })

      /* Price descending alone — the default «ویژه، سپس تازه‌ترین» tie-break
         would make the order dependent on the featured flag. */
      expect(prismaMock.product.findMany).toHaveBeenCalledWith(
         expect.objectContaining({ orderBy: { price: 'desc' } })
      )
   })

   it('sorts by the cheapest first', async () => {
      prismaMock.product.count.mockResolvedValue(1)
      prismaMock.product.findMany.mockResolvedValue([])

      await ProductsPage({
         searchParams: Promise.resolve({ sort: 'least_expensive' }),
      })

      expect(prismaMock.product.findMany).toHaveBeenCalledWith(
         expect.objectContaining({ orderBy: { price: 'asc' } })
      )
   })

   it('shows a disabled «بعدی» on the last page', async () => {
      /* Thirteen results over a page of twelve: two pages, and we are on the
         second — the control is a span so it cannot be clicked into an empty
         list, but the pager itself still renders. */
      prismaMock.product.count.mockResolvedValue(13)
      prismaMock.product.findMany.mockResolvedValue([])

      render(
         await ProductsPage({ searchParams: Promise.resolve({ page: '2' }) })
      )

      expect(
         screen.queryByRole('link', { name: 'بعدی' })
      ).not.toBeInTheDocument()
      expect(screen.getByText('بعدی')).toHaveAttribute('aria-disabled', 'true')
      expect(screen.getByRole('link', { name: 'قبلی' })).toBeInTheDocument()
   })

   it('works when Next passes no search params object at all', async () => {
      prismaMock.product.count.mockResolvedValue(0)
      prismaMock.product.findMany.mockResolvedValue([])

      render(
         await ProductsPage({
            searchParams: Promise.resolve(undefined),
         } as never)
      )

      expect(prismaMock.product.count).toHaveBeenCalled()
   })

   it('opens the facets named in an expanded query parameter', async () => {
      /* «بیشتر» writes `?facets=rang`; the page has to read it back or every
         render would collapse the list the shopper just opened. */
      prismaMock.product.count.mockResolvedValue(0)
      prismaMock.product.findMany.mockResolvedValue([])
      prismaMock.attributeDefinition.findMany.mockResolvedValue([
         { id: 'def-rang' },
      ])
      prismaMock.productAttributeValue.findMany.mockResolvedValue(
         Array.from({ length: 8 }, (_, index) => ({
            productId: `p${index}`,
            valueBoolean: null,
            definition: {
               id: 'def-rang',
               key: 'rang',
               name: 'رنگ',
               type: 'SINGLE_SELECT',
            },
            option: {
               id: `opt-${index}`,
               value: `v${index}`,
               label: `رنگ ${index}`,
               colorCode: null,
            },
         }))
      )

      render(
         await ProductsPage({
            searchParams: Promise.resolve({ facets: 'rang' }),
         })
      )

      const panel = within(screen.getByTestId('listing-filters'))

      /* Open: all eight values are offered, not the collapsed six. */
      expect(panel.getByText('رنگ 7')).toBeInTheDocument()
      expect(panel.getByText('رنگ 5')).toBeInTheDocument()
      expect(panel.getByText('کمتر')).toBeInTheDocument()
   })

   it('treats a repeated facet parameter as nothing open', async () => {
      prismaMock.product.count.mockResolvedValue(0)
      prismaMock.product.findMany.mockResolvedValue([])

      render(
         await ProductsPage({
            /* `?facets=a&facets=b` parses to an array, which is not a single
               key — the page must not pass it into the parser. */
            searchParams: Promise.resolve({
               facets: ['rang', 'brand'],
            } as never),
         })
      )

      expect(prismaMock.product.count).toHaveBeenCalled()
   })
})

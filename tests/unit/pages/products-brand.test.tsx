import ProductsPage from '@/app/(store)/(routes)/products/page'
import { render, screen, within } from '@testing-library/react'

import { prismaMock } from '../support/db'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/navigation', () => import('../support/navigation'))

const ACME = { id: 'br1', title: 'Acme' }

describe('storefront brand filter', () => {
   it('filters the listing by brand title instead of free-text search', async () => {
      prismaMock.product.count.mockResolvedValue(2)
      prismaMock.product.findMany.mockResolvedValue([])

      render(
         await ProductsPage({
            searchParams: Promise.resolve({ brand: 'Acme' }),
         })
      )

      expect(prismaMock.product.count).toHaveBeenCalledWith({
         where: expect.objectContaining({
            status: 'PUBLISHED',
            brand: { is: { title: 'Acme' } },
         }),
      })
      /* A brand is an exact filter: no search variants leak into the where. */
      expect(
         prismaMock.product.count.mock.calls.at(-1)?.[0]?.where
      ).not.toHaveProperty('OR')
   })

   it('offers only brands that have a published product', async () => {
      prismaMock.product.count.mockResolvedValue(0)
      prismaMock.product.findMany.mockResolvedValue([])
      prismaMock.brand.findMany.mockResolvedValue([ACME])

      render(await ProductsPage({ searchParams: Promise.resolve({}) }))

      expect(prismaMock.brand.findMany).toHaveBeenCalledWith({
         where: { products: { some: { status: 'PUBLISHED' } } },
         select: { id: true, title: true },
         orderBy: { title: 'asc' },
      })
      /* The control is rendered with every brand as an option. */
      expect(
         screen.getByRole('combobox', { name: 'فیلتر برند' })
      ).toHaveTextContent('همه برندها')
   })

   it('shows the active brand on the control and keeps it across pagination', async () => {
      prismaMock.product.count.mockResolvedValue(30)
      prismaMock.product.findMany.mockResolvedValue([])
      prismaMock.brand.findMany.mockResolvedValue([ACME])

      render(
         await ProductsPage({
            searchParams: Promise.resolve({ brand: 'Acme', page: '2' }),
         })
      )

      expect(
         screen.getByRole('combobox', { name: 'فیلتر برند' })
      ).toHaveTextContent('Acme')
      expect(screen.getByRole('link', { name: 'بعدی' })).toHaveAttribute(
         'href',
         expect.stringContaining('brand=Acme')
      )
      expect(screen.getByRole('link', { name: 'قبلی' })).toHaveAttribute(
         'href',
         expect.stringContaining('brand=Acme')
      )
   })

   it('round-trips the brand through the search form as a hidden input', async () => {
      prismaMock.product.count.mockResolvedValue(1)
      prismaMock.product.findMany.mockResolvedValue([])
      prismaMock.brand.findMany.mockResolvedValue([ACME])

      render(
         await ProductsPage({
            searchParams: Promise.resolve({ brand: 'Acme', q: 'کیف' }),
         })
      )

      /* Submitting the search form must not silently drop the brand. */
      expect(
         document.querySelector('input[name="brand"]')
      ).toHaveAttribute('value', 'Acme')
      /* «پاک‌کردن جستجو» drops only the text query. */
      expect(screen.getByRole('link', { name: 'پاک‌کردن جستجو' })).toHaveAttribute(
         'href',
         expect.stringContaining('brand=Acme')
      )
   })

   it('reports a brand-only miss as "no results", not "nothing in this category"', async () => {
      prismaMock.product.count.mockResolvedValue(0)
      prismaMock.product.findMany.mockResolvedValue([])
      prismaMock.brand.findMany.mockResolvedValue([ACME])

      render(
         await ProductsPage({
            searchParams: Promise.resolve({ brand: 'Acme' }),
         })
      )

      expect(screen.getByText('محصولی پیدا نشد')).toBeInTheDocument()
      expect(
         screen.queryByText('محصولی در این دسته موجود نیست')
      ).not.toBeInTheDocument()
   })

   it('keeps the brand on the facet links so spec filters compose with it', async () => {
      prismaMock.product.count.mockResolvedValue(1)
      prismaMock.product.findMany.mockResolvedValue([])
      prismaMock.brand.findMany.mockResolvedValue([ACME])
      prismaMock.attributeDefinition.findMany.mockResolvedValue([
         { id: 'def-rang' },
      ])
      prismaMock.productAttributeValue.findMany.mockResolvedValue([
         {
            productId: 'p1',
            valueBoolean: null,
            definition: {
               id: 'def-rang',
               key: 'rang',
               name: 'رنگ',
               type: 'SINGLE_SELECT',
            },
            option: {
               id: 'opt-black',
               value: 'black',
               label: 'مشکی',
               colorCode: null,
            },
         },
      ])

      render(
         await ProductsPage({
            searchParams: Promise.resolve({ brand: 'Acme' }),
         })
      )

      /* The panel renders twice (mobile sheet + desktop sidebar). */
      expect(
         within(screen.getByTestId('listing-filters')).getByRole('link', {
            name: /مشکی/,
         })
      ).toHaveAttribute(
         'href',
         expect.stringContaining('brand=Acme')
      )
   })
})

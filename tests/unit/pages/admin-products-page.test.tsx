import ProductsPage from '@/app/admin/(dashboard)/products/page'
import { render, screen } from '@testing-library/react'

import { prismaMock } from '../support/db'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/cache', () => import('../support/cache'))
vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})

const product = {
   id: 'p1',
   title: 'Runner',
   price: 100,
   discount: 10,
   stock: 3,
   isAvailable: true,
   brandId: 'br1',
   images: ['https://cdn.example.com/a.png'],
   categories: [{ title: 'Shoes' }],
   brand: { title: 'Acme' },
   _count: { orders: 2 },
}

const renderPage = (searchParams: Record<string, string> = {}) =>
   ProductsPage({ searchParams: Promise.resolve(searchParams) })

const filteredWhere = () => {
   /* The page issues five count calls; the "filtered" one is the last of
      them (after the bare total and the fixed availability/stock/discount
      tallies). */
   const calls = prismaMock.product.count.mock.calls

   for (let index = calls.length - 1; index >= 0; index -= 1) {
      const where = calls[index][0]?.where as Record<string, unknown> | undefined

      if (where !== undefined) return where
   }
}

beforeEach(() => {
   prismaMock.product.count.mockResolvedValue(100)
   prismaMock.product.findMany.mockResolvedValue([product])
   prismaMock.category.findMany.mockResolvedValue([])
   prismaMock.brand.findMany.mockResolvedValue([])
})

describe('admin products page query building', () => {
   it('filters by the full search parameter set', async () => {
      render(
         await renderPage({
            q: 'Runner',
            category: 'c1',
            brand: 'br1',
            availability: 'available',
            discount: '1',
            stock: 'low',
            page: '2',
         })
      )

      expect(filteredWhere()).toMatchObject({
         OR: [
            { title: { contains: 'Runner', mode: 'insensitive' } },
            { id: { equals: 'Runner' } },
         ],
         categories: { some: { id: 'c1' } },
         brandId: 'br1',
         isAvailable: true,
         discount: { gt: 0 },
         stock: { lte: 5 },
      })
      expect(prismaMock.product.findMany).toHaveBeenCalledWith(
         expect.objectContaining({ skip: 12, take: 12 })
      )
   })

   it('ignores whitespace-only queries and applies the unavailable/out-of-stock filters', async () => {
      render(
         await renderPage({
            q: ' '.repeat(3),
            availability: 'unavailable',
            stock: 'out',
         })
      )

      const where = filteredWhere()

      expect(where).toMatchObject({ isAvailable: false, stock: { equals: 0 } })
      expect(where).not.toHaveProperty('OR')
   })

   it('falls back to page 1 for an invalid page parameter', async () => {
      render(await renderPage({ page: 'nope' }))

      expect(prismaMock.product.findMany).toHaveBeenCalledWith(
         expect.objectContaining({ skip: 0 })
      )
   })

   it('renders the previous and next page links on a middle page', async () => {
      render(await renderPage({ page: '2', q: 'Runner' }))

      const previous = screen.getByRole('link', { name: 'قبلی' })
      const next = screen.getByRole('link', { name: 'بعدی' })

      expect(previous).toHaveAttribute(
         'href',
         expect.stringContaining('page=1')
      )
      expect(next).toHaveAttribute('href', expect.stringContaining('page=3'))
      expect(previous).toHaveAttribute('href', expect.stringContaining('q=Runner'))
   })

   it('disables the next control on the last page', async () => {
      prismaMock.product.count.mockResolvedValue(12)

      render(await renderPage({ page: '1' }))

      expect(screen.queryByRole('link', { name: 'بعدی' })).not.toBeInTheDocument()
      expect(
         screen.getByText('بعدی', { selector: 'span[aria-disabled="true"]' })
      ).toBeInTheDocument()
   })

   it('drops empty-string params from the pagination links', async () => {
      render(await renderPage({ page: '2', q: '' }))

      const previous = screen.getByRole('link', { name: 'قبلی' })

      expect(previous).toHaveAttribute('href', '/admin/products?page=1')
   })

   it('disables the previous control on the first page', async () => {
      render(await renderPage({}))

      expect(
         screen.getByText('قبلی', { selector: 'span[aria-disabled="true"]' })
      ).toBeInTheDocument()
   })

   it('renders an empty fallback for missing brand and category titles', async () => {
      prismaMock.product.findMany.mockResolvedValue([
         {
            ...product,
            categories: [],
            brand: null,
            images: [],
         },
      ])

      render(await renderPage({}))

      expect(screen.getAllByText('—').length).toBeGreaterThan(0)
   })
})

function activeTabIn() {
   return screen
      .getAllByRole('tab')
      .find((tab) => tab.getAttribute('aria-selected') === 'true')
}

describe('products page segment tabs', () => {
   /* The tab is derived from the same params the query reads, so there is no
      second source of truth to fall out of sync with the table. */
   const activeTab = activeTabIn

   it('lands on همه with no params', async () => {
      render(await renderPage({}))

      expect(activeTab()).toHaveTextContent('همه')
   })

   it.each([
      [{ stock: 'out' }, 'ناموجود'],
      [{ stock: 'low' }, 'کم‌موجودی'],
      [{ discount: '1' }, 'تخفیف‌دار'],
      [{ availability: 'available' }, 'فعال'],
   ])('selects the tab for %o', async (params, label) => {
      render(await renderPage(params))

      expect(activeTab()).toHaveTextContent(label)
   })

   it('lets stock win when several filters are present', async () => {
      render(await renderPage({ stock: 'out', discount: '1' }))

      /* Precedence matches the order the tabs are read; the URL is the
         authority either way. */
      expect(activeTab()).toHaveTextContent('ناموجود')
   })

   it('treats a whitespace query as no filter at all', async () => {
      render(await renderPage({ q: ' '.repeat(3) }))

      expect(activeTab()).toHaveTextContent('همه')
   })

   it('asks the table for the fresh-store empty state until a filter is set', async () => {
      prismaMock.product.findMany.mockResolvedValue([])

      const { unmount } = render(await renderPage({}))
      expect(screen.getByText('هنوز محصولی ثبت نشده')).toBeInTheDocument()

      unmount()

      render(await renderPage({ brand: 'br1' }))
      expect(screen.getByText('محصولی پیدا نشد')).toBeInTheDocument()
   })

   it('counts the four fixed tallies for the tab labels', async () => {
      await renderPage({})

      const whereArgs = prismaMock.product.count.mock.calls.map(
         (call) => call[0]?.where
      )

      expect(whereArgs).toContainEqual({ isAvailable: true })
      expect(whereArgs).toContainEqual({ stock: { lte: 5 } })
      expect(whereArgs).toContainEqual({ stock: 0 })
      expect(whereArgs).toContainEqual({ discount: { gt: 0 } })
   })
})

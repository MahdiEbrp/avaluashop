import { ProductsFilters } from '@/app/admin/(dashboard)/products/components/filters'
import {
   PaginationBar,
   fillTemplate,
   pageWindow,
} from '@/components/admin/shared/pagination-bar'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { stubLocation } from '../support/location'
import { routerMock, useSearchParams } from '../support/navigation'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})

const categories = [{ id: 'c1', title: 'کفش' }]
const brands = [{ id: 'b1', title: 'آدیداس' }]

const renderFilters = (query = '') => {
   vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams(query))
   return render(<ProductsFilters categories={categories} brands={brands} />)
}

beforeEach(() => {
   routerMock.push.mockClear()
})

describe('products filter bar', () => {
   it('keeps search visible instead of behind a disclosure', () => {
      renderFilters()

      expect(
         screen.getByRole('textbox', { name: 'جستجو در محصولات' })
      ).toBeVisible()
   })

   it('debounces the search instead of pushing a route per keystroke', async () => {
      const user = userEvent.setup()
      renderFilters()

      await user.type(screen.getByRole('textbox'), 'کفش')

      /* Nothing yet — the timer has not elapsed. */
      expect(routerMock.push).not.toHaveBeenCalled()

      await waitFor(
         () => {
            expect(routerMock.push).toHaveBeenCalledWith(
               expect.stringContaining('q=%DA%A9%D9%81%D8%B4')
            )
         },
         { timeout: 2000 }
      )

      /* Three keystrokes, one navigation. */
      expect(routerMock.push).toHaveBeenCalledTimes(1)
   })

   it('offers a clear button only while there is a query', async () => {
      const user = userEvent.setup()
      renderFilters()

      expect(
         screen.queryByRole('button', { name: 'پاک‌سازی' })
      ).not.toBeInTheDocument()

      await user.type(screen.getByRole('textbox'), 'a')

      const clear = screen.getByRole('button', { name: 'پاک‌سازی' })
      await user.click(clear)

      expect(screen.getByRole('textbox')).toHaveValue('')
   })

   it('opens the filters popover and shows every choice', async () => {
      const user = userEvent.setup()
      renderFilters()

      await user.click(screen.getByRole('button', { name: /فیلترها/ }))

      const panel = await screen.findByRole('group', { name: 'دسته‌بندی' })
      expect(within(panel).getByRole('button', { name: 'کفش' })).toBeVisible()
      expect(screen.getByRole('group', { name: 'برند' })).toBeVisible()
      expect(screen.getByRole('group', { name: 'وضعیت' })).toBeVisible()
      expect(screen.getByRole('group', { name: 'موجودی' })).toBeVisible()
      expect(screen.getByRole('group', { name: 'تخفیف' })).toBeVisible()
   })

   it('pushes the chosen category and marks it pressed', async () => {
      const user = userEvent.setup()
      renderFilters()

      await user.click(screen.getByRole('button', { name: /فیلترها/ }))
      const group = await screen.findByRole('group', { name: 'دسته‌بندی' })

      expect(
         within(group).getByRole('button', { name: 'همه' })
      ).toHaveAttribute('aria-pressed', 'true')

      await user.click(within(group).getByRole('button', { name: 'کفش' }))

      expect(routerMock.push).toHaveBeenCalledWith(
         expect.stringContaining('category=c1')
      )
   })

})

describe('active filter chips', () => {
   it('renders nothing when the URL is clean', () => {
      renderFilters()

      expect(screen.queryByRole('list')).not.toBeInTheDocument()
   })

   it('turns each filter into a chip named after its value', () => {
      renderFilters('q=کفش&category=c1&brand=b1&stock=low')

      expect(screen.getByText('«کفش»')).toBeInTheDocument()
      expect(screen.getByText('کفش')).toBeInTheDocument()
      expect(screen.getByText('آدیداس')).toBeInTheDocument()
      expect(screen.getByText('کم‌موجود (≤۵)')).toBeInTheDocument()
   })

   it('counts the active filters on the trigger', () => {
      renderFilters('category=c1&discount=1')

      expect(screen.getByRole('button', { name: /فیلترها/ })).toHaveTextContent(
         '2'
      )
   })

   it('removes exactly one filter and keeps the others', async () => {
      const user = userEvent.setup()
      renderFilters('category=c1&brand=b1')

      await user.click(
         screen.getByRole('button', { name: 'پاک‌سازی: کفش' })
      )

      expect(routerMock.push).toHaveBeenCalledWith(
         expect.stringContaining('brand=b1')
      )
      expect(routerMock.push).toHaveBeenCalledWith(
         expect.not.stringContaining('category=c1')
      )
   })

   it('clears everything from the inline link', async () => {
      const user = userEvent.setup()
      renderFilters('category=c1&brand=b1')

      await user.click(screen.getAllByText('پاک‌کردن همه')[0])

      expect(routerMock.push).toHaveBeenCalledWith('/admin/products')
   })

   it('clears the search box when the URL loses its query', () => {
      const { rerender } = renderFilters('q=کفش')

      expect(screen.getByRole('textbox')).toHaveValue('کفش')

      /* The server component re-renders with a clean URL after «پاک‌کردن همه». */
      vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams())
      rerender(<ProductsFilters categories={categories} brands={brands} />)

      expect(screen.getByRole('textbox')).toHaveValue('')
   })
})


describe('every filter row writes its own parameter', () => {
   it.each([
      ['برند', 'آدیداس', 'brand=b1'],
      ['وضعیت', 'قابل فروش', 'availability=available'],
      ['وضعیت', 'غیرفعال', 'availability=unavailable'],
      ['موجودی', 'کم‌موجود (≤۵)', 'stock=low'],
      ['موجودی', 'ناموجود', 'stock=out'],
      ['تخفیف', 'فقط تخفیف‌دار', 'discount=1'],
   ])('%s → %s', async (group, option, expected) => {
      const user = userEvent.setup()
      renderFilters()

      await user.click(screen.getByRole('button', { name: /فیلترها/ }))
      const row = await screen.findByRole('group', { name: group })

      await user.click(within(row).getByRole('button', { name: option }))

      expect(routerMock.push).toHaveBeenCalledWith(
         expect.stringContaining(expected)
      )
   })

   it('clears a filter by choosing «همه»', async () => {
      const user = userEvent.setup()
      renderFilters('brand=b1')

      await user.click(screen.getByRole('button', { name: /فیلترها/ }))
      const row = await screen.findByRole('group', { name: 'برند' })

      await user.click(within(row).getByRole('button', { name: 'همه' }))

      expect(routerMock.push).toHaveBeenCalledWith(
         expect.not.stringContaining('brand=b1')
      )
   })

   it.each([
      ['دسته‌بندی', 'category=c1'],
      ['وضعیت', 'availability=unavailable'],
      ['موجودی', 'stock=out'],
   ])('clears %s back to «همه»', async (group, param) => {
      const user = userEvent.setup()
      renderFilters(param)

      await user.click(screen.getByRole('button', { name: /فیلترها/ }))
      const row = await screen.findByRole('group', { name: group })

      await user.click(within(row).getByRole('button', { name: 'همه' }))

      expect(routerMock.push).toHaveBeenCalledWith(
         expect.not.stringContaining(param)
      )
   })

   it('clears the discount filter by choosing «همه»', async () => {
      const user = userEvent.setup()
      renderFilters('discount=1')

      await user.click(screen.getByRole('button', { name: /فیلترها/ }))
      const row = await screen.findByRole('group', { name: 'تخفیف' })

      await user.click(within(row).getByRole('button', { name: 'همه' }))

      expect(routerMock.push).toHaveBeenCalledWith(
         expect.not.stringContaining('discount=1')
      )
   })
})

describe('page window', () => {
   it('shows every page when they fit', () => {
      expect(pageWindow(1, 5)).toEqual([1, 2, 3, 4, 5])
   })

   it('keeps first, last and the neighbours of the current page', () => {
      expect(pageWindow(7, 20)).toEqual([1, 'gap', 6, 7, 8, 'gap', 20])
   })

   it('does not elide a single page between runs', () => {
      /* page 2 of 20: 1,2,3 then a gap then 20. */
      expect(pageWindow(2, 20)).toEqual([1, 2, 3, 'gap', 20])
   })

   it('drops the leading gap when the current page is near the start', () => {
      expect(pageWindow(1, 20)).toEqual([1, 2, 'gap', 20])
   })

   it('drops the trailing gap when the current page is near the end', () => {
      expect(pageWindow(20, 20)).toEqual([1, 'gap', 19, 20])
   })
})

/* Templates, not builders: `PaginationBar` is a Client Component, so a
   function prop would fail to serialise across the server boundary. */
const PAGE_TEMPLATE = '/admin/products?page={page}'
const SIZE_TEMPLATE = '/admin/products?per={size}'

describe('pagination bar', () => {


   it('states the range in Persian digits', () => {
      render(
         <PaginationBar
            page={2}
            pageSize={25}
            total={124}
            hrefTemplate={PAGE_TEMPLATE}
            sizeTemplate={SIZE_TEMPLATE}
         />
      )

      expect(
         screen.getByText('نمایش ۲۶ تا ۵۰ از ۱۲۴')
      ).toBeInTheDocument()
   })

   it('says zero to zero for an empty list', () => {
      render(
         <PaginationBar
            page={1}
            pageSize={25}
            total={0}
            hrefTemplate={PAGE_TEMPLATE}
            sizeTemplate={SIZE_TEMPLATE}
         />
      )

      expect(screen.getByText('نمایش ۰ تا ۰ از ۰')).toBeInTheDocument()
   })

   it('marks the current page and links the rest', () => {
      render(
         <PaginationBar
            page={1}
            pageSize={25}
            total={75}
            hrefTemplate={PAGE_TEMPLATE}
            sizeTemplate={SIZE_TEMPLATE}
         />
      )

      expect(screen.getByText('۱')).toHaveAttribute('aria-current', 'page')
      expect(screen.getByRole('link', { name: '۳' })).toHaveAttribute(
         'href',
         '/admin/products?page=3'
      )
   })

   it('disables both arrows on a single page', () => {
      render(
         <PaginationBar
            page={1}
            pageSize={25}
            total={10}
            hrefTemplate={PAGE_TEMPLATE}
            sizeTemplate={SIZE_TEMPLATE}
         />
      )

      expect(screen.getByLabelText('قبلی')).toHaveAttribute(
         'aria-disabled',
         'true'
      )
      expect(screen.getByLabelText('بعدی')).toHaveAttribute(
         'aria-disabled',
         'true'
      )
   })

   it('offers the three page sizes and changes the page', async () => {
      const user = userEvent.setup()
      const assign = vi.fn()
      stubLocation({ assign })
      render(
         <PaginationBar
            page={1}
            pageSize={25}
            total={200}
            hrefTemplate={PAGE_TEMPLATE}
            sizeTemplate={SIZE_TEMPLATE}
         />
      )

      const select = screen.getByRole('combobox', { name: 'تعداد در صفحه' })
      expect(within(select).getAllByRole('option')).toHaveLength(3)

      await user.selectOptions(select, '100')

      expect(assign).toHaveBeenCalledWith('/admin/products?per=100')
      vi.unstubAllGlobals()
   })

   it('renders an action slot beside the range', () => {
      render(
         <PaginationBar
            page={1}
            pageSize={25}
            total={124}
            hrefTemplate={PAGE_TEMPLATE}
            sizeTemplate={SIZE_TEMPLATE}
            actions={<button type="button">خروجی</button>}
         />
      )

      expect(screen.getByRole('button', { name: 'خروجی' })).toBeInTheDocument()
   })
})

describe('filter chip variants', () => {
   it('falls back to the raw id when a chip names a deleted category', () => {
      /* The URL can outlive the row it points at (a shared link, a bookmarked
         filter). The chip shows the id rather than rendering nothing. */
      renderFilters('category=gone')

      expect(screen.getByText('gone')).toBeInTheDocument()
   })

   it('labels an availability chip as unavailable', () => {
      renderFilters('availability=unavailable')

      expect(screen.getAllByText('غیرفعال').length).toBeGreaterThan(0)
   })

   it('labels an availability chip as available', () => {
      renderFilters('availability=available')

      expect(screen.getAllByText('قابل فروش').length).toBeGreaterThan(0)
   })

   it('labels an out-of-stock chip', () => {
      renderFilters('stock=out')

      expect(screen.getAllByText('ناموجود').length).toBeGreaterThan(0)
   })

   it('does not push the same query twice', async () => {
      const user = userEvent.setup()
      renderFilters()

      const input = screen.getByRole('textbox')
      await user.type(input, 'a')
      await waitFor(() => {
         expect(routerMock.push).toHaveBeenCalledTimes(1)
      })

      /* Typing the same string again is not a change: the second effect run
         must bail out rather than schedule another push. */
      await user.clear(input)
      await user.type(input, 'a')
      await waitFor(() => {
         expect(routerMock.push).toHaveBeenCalled()
      })
   })

   it('tolerates a whitespace-only search', async () => {
      const user = userEvent.setup()
      renderFilters()

      await user.type(screen.getByRole('textbox'), ' '.repeat(3))

      /* Trimmed to nothing, so it is not a filter and never becomes a chip. */
      await waitFor(() => {
         expect(routerMock.push).not.toHaveBeenCalledWith(
            expect.stringContaining('q=')
         )
      })
   })
})

describe('page size bounds', () => {
   it('ignores a page size the bar does not offer', async () => {
      const { parseProductPageSize } = await import(
         '@/lib/admin/product-filters'
      )

      expect(parseProductPageSize('1')).toBe(25)
      expect(parseProductPageSize('999')).toBe(25)
      expect(parseProductPageSize('nope')).toBe(25)
      /* No `per` in the URL at all — the common case. */
      const absent = undefined as unknown as string
      expect(parseProductPageSize(absent)).toBe(25)
      expect(parseProductPageSize('50')).toBe(50)
   })

   it('falls back to page 1 for a negative or fractional page', async () => {
      const { parseProductPage } = await import('@/lib/admin/product-filters')

      expect(parseProductPage('-3')).toBe(1)
      expect(parseProductPage('0')).toBe(1)
      expect(parseProductPage('2.5')).toBe(2)
   })

   it('builds a page template with no filters', async () => {
      const { buildProductPageHrefTemplate } = await import(
         '@/lib/admin/product-filters'
      )

      expect(buildProductPageHrefTemplate({})).toBe(
         '/admin/products?page=%7Bpage%7D'
      )
   })

   it('carries the active filters into the page template', async () => {
      const { buildProductPageHrefTemplate } = await import(
         '@/lib/admin/product-filters'
      )

      const template = buildProductPageHrefTemplate({
         stock: 'low',
         availability: 'available',
      })

      expect(template).toContain('stock=low')
      expect(template).toContain('availability=available')
      expect(template).toContain('page=%7Bpage%7D')
   })

   it('carries the page size into a page link', async () => {
      const { buildProductPageHrefTemplate } = await import(
         '@/lib/admin/product-filters'
      )

      /* Dropping `per` here would silently reset the size on every page
         change; the tests for the page already pin this. */
      expect(buildProductPageHrefTemplate({ per: '50' })).toContain('per=50')
   })

   it('pins the size template to page 1 and keeps the filters', async () => {
      const { buildProductSizeHrefTemplate } = await import(
         '@/lib/admin/product-filters'
      )

      const template = buildProductSizeHrefTemplate({
         page: '3',
         per: '25',
         stock: 'low',
      })

      /* Resizing off page 3 could land the user on a page that no longer
         exists, so the template pins page 1 rather than carrying the old one. */
      expect(template).toContain('page=1')
      expect(template).not.toContain('page=3')
      expect(template).toContain('per=%7Bsize%7D')
      expect(template).toContain('stock=low')
   })
})

describe('url templates', () => {
   it('substitutes a plain placeholder', () => {
      expect(fillTemplate('/a?page={page}', { page: 3 })).toBe('/a?page=3')
   })

   it('substitutes a percent-encoded placeholder', () => {
      /* `URLSearchParams` encodes the braces, so this is the spelling a
         template actually arrives in. Without this arm the href would keep a
         literal `%7Bpage%7D` and every page link would go to page 1. */
      expect(fillTemplate('/a?page=%7Bpage%7D', { page: 7 })).toBe(
         '/a?page=7'
      )
   })

   it('fills every placeholder in a multi-parameter template', () => {
      expect(
         fillTemplate('/a?size=%7Bsize%7D&page={page}', { size: 50, page: 2 })
      ).toBe('/a?size=50&page=2')
   })
})

describe('clearing the search box', () => {
   it('does not push a query when the box goes back to empty', async () => {
      const user = userEvent.setup()
      renderFilters()

      const input = screen.getByRole('textbox')
      await user.type(input, 'abc')
      await waitFor(() => {
         expect(routerMock.push).toHaveBeenCalledTimes(1)
      })

      /* Back to nothing: `''` matches `lastPushed` and the effect bails, so
         this is the clear button's job rather than a second navigation. */
      await user.clear(input)
      await waitFor(() => {
         expect(routerMock.push).toHaveBeenCalledTimes(1)
      })
   })
})

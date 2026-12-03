import { ExportCsvButton } from '@/app/admin/(dashboard)/products/components/export-csv-button'
import { ProductsFilters } from '@/app/admin/(dashboard)/products/components/filters'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { routerMock } from '../support/navigation'

let currentSearchParams = new URLSearchParams()

vi.mock('next/navigation', async () => {
   const navigation = await import('../support/navigation')

   return {
      ...navigation,
      useRouter: () => routerMock,
      useSearchParams: () => currentSearchParams,
   }
})

const user = () => userEvent.setup({ pointerEventsCheck: 0 })

const filtersTrigger = () =>
   screen.getByRole('button', { name: 'فیلتر محصولات' })

/** Opens the collapsed filter card unless a filter is already active in the URL. */
async function openFilters() {
   if (filtersTrigger().getAttribute('aria-expanded') === 'false') {
      await user().click(filtersTrigger())
   }
}

const categories = [{ id: 'c1', title: 'Shoes' }]
const brands = [{ id: 'br1', title: 'Acme' }]

beforeEach(() => {
   currentSearchParams = new URLSearchParams()
   routerMock.push.mockClear()
})

describe('ProductsFilters', () => {
   it('initialises the query field from the search params', async () => {
      currentSearchParams = new URLSearchParams('q=Runner&category=c1')

      render(<ProductsFilters categories={categories} brands={brands} />)
      await openFilters()

      expect(screen.getByRole('textbox')).toHaveValue('Runner')
   })

   it('pushes the trimmed query on submit', async () => {
      render(<ProductsFilters categories={categories} brands={brands} />)
      await openFilters()

      await user().type(screen.getByRole('textbox'), '  Runner  ')
      await user().click(screen.getByRole('button', { name: 'اعمال فیلترها' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/products?q=Runner')
   })

   it('omits the query string entirely when nothing is set', async () => {
      render(<ProductsFilters categories={categories} brands={brands} />)
      await openFilters()

      const textbox = screen.getByRole('textbox')
      const form = textbox.closest('form')

      if (!form) throw new Error('expected the filter form to render')
      fireEvent.submit(form)

      expect(routerMock.push).toHaveBeenCalledWith('/admin/products')
   })

   it('merges active filters into the pushed params', async () => {
      currentSearchParams = new URLSearchParams(
         'category=c1&brand=br1&availability=available&discount=1&stock=low'
      )
      render(<ProductsFilters categories={categories} brands={brands} />)
      await openFilters()

      await user().type(screen.getByRole('textbox'), 'Runner')
      await user().click(screen.getByRole('button', { name: 'اعمال فیلترها' }))

      const pushed = routerMock.push.mock.calls[0][0] as string

      expect(pushed).toContain('q=Runner')
      expect(pushed).toContain('category=c1')
      expect(pushed).toContain('brand=br1')
      expect(pushed).toContain('availability=available')
      expect(pushed).toContain('discount=1')
      expect(pushed).toContain('stock=low')
   })

   it.each([
      {
         label: 'دسته‌بندی',
         option: 'Shoes',
         expected: '/admin/products?category=c1',
      },
      { label: 'برند', option: 'Acme', expected: '/admin/products?brand=br1' },
      {
         label: 'وضعیت',
         option: 'غیرفعال',
         expected: '/admin/products?availability=unavailable',
      },
      {
         label: 'موجودی',
         option: 'ناموجود',
         expected: '/admin/products?stock=out',
      },
   ])('selects an option in $label', async ({ label, option, expected }) => {
      render(<ProductsFilters categories={categories} brands={brands} />)
      await openFilters()

      await user().click(screen.getByRole('combobox', { name: label }))
      await user().click(await screen.findByRole('option', { name: option }))

      expect(routerMock.push).toHaveBeenCalledWith(expected)
   })

   it.each([
      { label: 'دسته‌بندی', param: 'category=c1' },
      { label: 'برند', param: 'brand=br1' },
      { label: 'وضعیت', param: 'availability=unavailable' },
      { label: 'موجودی', param: 'stock=out' },
   ])('clears a previously selected $label', async ({ label, param }) => {
      currentSearchParams = new URLSearchParams(param)
      render(<ProductsFilters categories={categories} brands={brands} />)
      await openFilters()

      await user().click(screen.getByRole('combobox', { name: label }))
      await user().click(await screen.findByRole('option', { name: 'همه' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/products')
   })

   it('hides the discount filter until the advanced section is opened', async () => {
      render(<ProductsFilters categories={categories} brands={brands} />)
      await openFilters()

      expect(
         screen.queryByRole('combobox', { name: 'تخفیف' })
      ).not.toBeInTheDocument()

      const toggle = screen.getByRole('button', { name: 'فیلتر پیشرفته' })

      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      await user().click(toggle)
      expect(toggle).toHaveAttribute('aria-expanded', 'true')
      expect(
         screen.getByRole('combobox', { name: 'تخفیف' })
      ).toBeInTheDocument()

      await user().click(toggle)
      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      expect(
         screen.queryByRole('combobox', { name: 'تخفیف' })
      ).not.toBeInTheDocument()
   })

   it('keeps the advanced section open when a discount filter is already active', async () => {
      currentSearchParams = new URLSearchParams('discount=1')
      render(<ProductsFilters categories={categories} brands={brands} />)
      await openFilters()

      expect(
         screen.getByRole('button', { name: 'فیلتر پیشرفته' })
      ).toHaveAttribute('aria-expanded', 'true')
      expect(
         screen.getByRole('combobox', { name: 'تخفیف' })
      ).toBeInTheDocument()
   })

   it('selects a discount option after opening the advanced section', async () => {
      render(<ProductsFilters categories={categories} brands={brands} />)
      await openFilters()

      await user().click(screen.getByRole('button', { name: 'فیلتر پیشرفته' }))
      await user().click(screen.getByRole('combobox', { name: 'تخفیف' }))
      await user().click(
         await screen.findByRole('option', { name: 'فقط تخفیف‌دار' })
      )

      expect(routerMock.push).toHaveBeenCalledWith('/admin/products?discount=1')
   })

   it('clears a previously selected discount after opening the advanced section', async () => {
      currentSearchParams = new URLSearchParams('discount=1')
      render(<ProductsFilters categories={categories} brands={brands} />)
      await openFilters()

      await user().click(screen.getByRole('combobox', { name: 'تخفیف' }))
      await user().click(await screen.findByRole('option', { name: 'همه' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/products')
   })

   it('starts collapsed and reveals the fields only after opening', async () => {
      render(<ProductsFilters categories={categories} brands={brands} />)

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument()

      await user().click(filtersTrigger())

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByRole('textbox')).toBeInTheDocument()

      await user().click(filtersTrigger())

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
   })

   it('auto-opens with a count chip while filters are active in the URL', () => {
      currentSearchParams = new URLSearchParams('q=Runner&category=c1')
      render(<ProductsFilters categories={categories} brands={brands} />)

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByText('۲ فیلتر فعال')).toBeInTheDocument()
   })

   it('lets the user collapse the card even while filters stay active', async () => {
      currentSearchParams = new URLSearchParams('q=Runner')
      render(<ProductsFilters categories={categories} brands={brands} />)

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'true')
      await user().click(filtersTrigger())

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
      expect(screen.getByText('۱ فیلتر فعال')).toBeInTheDocument()
   })

   it('re-opens automatically when the active state flips to active', async () => {
      const { rerender } = render(
         <ProductsFilters categories={categories} brands={brands} />
      )

      /* Manually open the empty card; the manual choice must not survive
         the transition to "filters are active". */
      await user().click(filtersTrigger())
      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'true')

      currentSearchParams = new URLSearchParams('q=Runner')
      rerender(<ProductsFilters categories={categories} brands={brands} />)

      expect(filtersTrigger()).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByText('۱ فیلتر فعال')).toBeInTheDocument()
   })

   it('clears everything with the clear button', async () => {
      currentSearchParams = new URLSearchParams('q=Runner&category=c1')
      render(<ProductsFilters categories={categories} brands={brands} />)
      await openFilters()

      await user().click(screen.getByRole('button', { name: 'پاک‌سازی' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/products')
      expect(screen.getByRole('textbox')).toHaveValue('')
   })
})

describe('ExportCsvButton', () => {
   const row = {
      id: 'p1',
      title: 'Runner "Pro", size 42\nblue',
      price: 100,
      discount: 10,
      stock: 5,
      sales: 12,
      isAvailable: true,
      category: 'Shoes',
      brand: 'Acme',
   }

   it('downloads a BOM-prefixed CSV with escaped cells', async () => {
      const blobs: Blob[] = []
      const createObjectURL = vi.fn((blob: Blob) => {
         blobs.push(blob)
         return 'blob:csv-url'
      })
      const revokeObjectURL = vi.fn()
      vi.stubGlobal(
         'URL',
         Object.assign(URL, { createObjectURL, revokeObjectURL })
      )
      const clicks = vi
         .spyOn(HTMLAnchorElement.prototype, 'click')
         .mockImplementation(vi.fn())

      render(<ExportCsvButton rows={[row]} />)
      await user().click(screen.getByRole('button', { name: 'خروجی CSV' }))

      expect(createObjectURL).toHaveBeenCalledTimes(1)
      expect(clicks).toHaveBeenCalledTimes(1)
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:csv-url')

      /* The file starts with a BOM (checked as raw bytes, since Blob.text()
         strips it per the encoding spec). */
      const bytes = new Uint8Array(await blobs[0].arrayBuffer())

      expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
      expect(blobs[0].type).toBe('text/csv;charset=utf-8')

      const text = await blobs[0].text()

      expect(text).toContain(
         'id,title,price,discount,stock,sales,isAvailable,category,brand'
      )
      expect(text).toContain('"Runner ""Pro"", size 42\nblue"')
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
   })
})

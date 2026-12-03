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

const categories = [{ id: 'c1', title: 'Shoes' }]
const brands = [{ id: 'br1', title: 'Acme' }]

beforeEach(() => {
   currentSearchParams = new URLSearchParams()
   routerMock.push.mockClear()
})

describe('ProductsFilters', () => {
   it('initialises the query field from the search params', () => {
      currentSearchParams = new URLSearchParams('q=Runner&category=c1')

      render(<ProductsFilters categories={categories} brands={brands} />)

      expect(screen.getByRole('textbox')).toHaveValue('Runner')
   })

   it('pushes the trimmed query on submit', async () => {
      render(<ProductsFilters categories={categories} brands={brands} />)

      await user().type(screen.getByRole('textbox'), '  Runner  ')
      await user().click(screen.getByRole('button', { name: 'اعمال فیلترها' }))

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/products?q=Runner'
      )
   })

   it('omits the query string entirely when nothing is set', () => {
      render(<ProductsFilters categories={categories} brands={brands} />)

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
      { label: 'دسته‌بندی', option: 'Shoes', expected: '/admin/products?category=c1' },
      { label: 'برند', option: 'Acme', expected: '/admin/products?brand=br1' },
      { label: 'وضعیت انتشار', option: 'غیرفعال', expected: '/admin/products?availability=unavailable' },
      { label: 'تخفیف', option: 'فقط تخفیف‌دار', expected: '/admin/products?discount=1' },
      { label: 'موجودی', option: 'ناموجود', expected: '/admin/products?stock=out' },
   ])('selects an option in $label', async ({ label, option, expected }) => {
      render(<ProductsFilters categories={categories} brands={brands} />)

      await user().click(screen.getByRole('combobox', { name: label }))
      await user().click(await screen.findByRole('option', { name: option }))

      expect(routerMock.push).toHaveBeenCalledWith(expected)
   })

   it.each([
      { label: 'دسته‌بندی', param: 'category=c1' },
      { label: 'برند', param: 'brand=br1' },
      { label: 'وضعیت انتشار', param: 'availability=unavailable' },
      { label: 'تخفیف', param: 'discount=1' },
      { label: 'موجودی', param: 'stock=out' },
   ])('clears a previously selected $label', async ({ label, param }) => {
      currentSearchParams = new URLSearchParams(param)
      render(<ProductsFilters categories={categories} brands={brands} />)

      await user().click(screen.getByRole('combobox', { name: label }))
      await user().click(
         await screen.findByRole('option', { name: 'همه' })
      )

      expect(routerMock.push).toHaveBeenCalledWith('/admin/products')
   })

   it('clears everything with the clear button', async () => {
      currentSearchParams = new URLSearchParams('q=Runner&category=c1')
      render(<ProductsFilters categories={categories} brands={brands} />)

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

      expect([...bytes.subarray(0, 3)]).toEqual([0xEF, 0xBB, 0xBF])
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

import { BannerForm } from '@/app/admin/(dashboard)/banners/components/banner-form'
import { BrandForm } from '@/app/admin/(dashboard)/brands/[brandId]/components/brand-form'
import { CategoryForm } from '@/app/admin/(dashboard)/categories/[categoryId]/components/category-form'
import { ProductForm } from '@/app/admin/(dashboard)/products/[productId]/components/product-form'
import AdminImageUpload from '@/components/admin/ui/image-upload'
import StoreImageUpload from '@/components/native/image-upload'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { widgetState, widgetStateSuccessAll } from '../../stubs/next-cloudinary'
import { uploadMock } from '../../stubs/vercel-blob'
import { last, present } from '../support/assert'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return {
      ...actual,
      ...navigation,
      useParams: () => ({
         bannerId: 'b1',
         brandId: 'br1',
         categoryId: 'c1',
         productId: 'p1',
      }),
   }
})

vi.mock('react-hot-toast', () => ({
   toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

/* Radix locks body pointer-events while a select is open, which jsdom cannot
   recompute; the pointer-events check is disabled for these interactions. */
const user = () => userEvent.setup({ pointerEventsCheck: 0 })

/** The one file input the Blob branch renders; throws if it is missing. */
const blobFileInput = (): HTMLInputElement => {
   const found = document.querySelector<HTMLInputElement>('input[type="file"]')
   if (!found) throw new Error('no file input rendered')

   return found
}

/** Picks a file in that input, the way the browser does. */
const pickFile = (name = 'photo.png', type = 'image/png') => {
   const file = new File(['bytes'], name, { type })
   fireEvent.change(blobFileInput(), { target: { files: [file] } })

   return file
}

const fetchSpy = (ok = true) =>
   vi.fn((url: string, _init?: RequestInit) =>
      Promise.resolve(
         /* The wizard's specs step loads attribute definitions — that
            endpoint answers with an array, every other form with {}. */
         url.includes('/api/admin/attributes')
            ? Response.json([])
            : new Response('{}', { status: ok ? 200 : 500 })
      )
   )

beforeEach(() => {
   widgetState.opens = 0
   widgetState.onSuccess = undefined
   widgetState.successes = []
})

describe('admin BannerForm', () => {
   it('creates a banner and returns to the list', async () => {
      const fetchMock = present(fetchSpy())
      vi.stubGlobal('fetch', fetchMock)
      const { toast } = await import('react-hot-toast')

      render(<BannerForm initialData={null} />)

      expect(
         screen.getByRole('heading', { name: 'ایجاد بنر' })
      ).toBeInTheDocument()

      await user().type(screen.getByPlaceholderText('مثلاً حراج زمستانه'), 'Sale')

      /* The image field is driven by the (stubbed) upload widget. */
      act(() => {
         widgetStateSuccessAll({
            info: {
               secure_url:
                  'https://res.cloudinary.com/demo/image/upload/v1/x.png',
            },
         })
      })

      await user().click(screen.getByRole('button', { name: 'ایجاد بنر' }))

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalled()
      })
      expect(fetchMock.mock.calls[0][0]).toBe('/api/admin/banners')
      expect(toast.success).toHaveBeenCalledWith('بنر ایجاد شد.')
      vi.unstubAllGlobals()
   })

   it('patches an existing banner', async () => {
      const fetchMock = fetchSpy()
      vi.stubGlobal('fetch', fetchMock)

      render(
         <BannerForm
            initialData={
               { id: 'b1', label: 'Sale', image: 'https://cdn/x.png' }
            }
         />
      )

      expect(screen.getByText('ویرایش بنر')).toBeInTheDocument()

      await user().click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledWith(
            '/api/admin/banners/b1',
            expect.objectContaining({ method: 'PATCH' })
         )
      })
      vi.unstubAllGlobals()
   })

   it('deletes an existing banner after confirmation', async () => {
      const fetchMock = fetchSpy()
      vi.stubGlobal('fetch', fetchMock)
      const { toast } = await import('react-hot-toast')

      render(
         <BannerForm
            initialData={
               { id: 'b1', label: 'Sale', image: 'https://cdn/x.png' }
            }
         />
      )

      const destructive = present(
         screen
            .getAllByRole('button')
            .find((button) => button.className.includes('destructive'))
      )
      await user().click(destructive)

      await waitFor(() => {
         expect(
            screen.getByRole('button', { name: 'تأیید و ادامه' })
         ).toBeInTheDocument()
      })
      await user().click(screen.getByRole('button', { name: 'تأیید و ادامه' }))

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledWith(
            '/api/admin/banners/b1',
            expect.objectContaining({ method: 'DELETE' })
         )
      })
      expect(toast.success).toHaveBeenCalledWith('بنر حذف شد.')
      vi.unstubAllGlobals()
   })

   it('reports a failed delete', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => {
            return Promise.reject(new Error('nope'))
         })
      )
      const { toast } = await import('react-hot-toast')
      vi.spyOn(console, 'error').mockImplementation(() => {
         /* noop */
      })

      render(
         <BannerForm
            initialData={
               { id: 'b1', label: 'Sale', image: 'https://cdn/x.png' }
            }
         />
      )

      await user().click(
         present(
            screen
               .getAllByRole('button')
               .find((button) => button.className.includes('destructive'))
         )
      )
      await user().click(
         screen.getByRole('button', { name: 'تأیید و ادامه' })
      )

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'حذف بنر انجام نشد. دوباره تلاش کنید.'
         )
      })
      vi.unstubAllGlobals()
   })
})

describe('admin BrandForm', () => {
   it('creates a brand', async () => {
      const fetchMock = fetchSpy()
      vi.stubGlobal('fetch', fetchMock)

      render(<BrandForm initialData={null} />)

      expect(
         screen.getByRole('heading', { name: 'ایجاد برند' })
      ).toBeInTheDocument()

      await user().type(screen.getByPlaceholderText('نام برند'), 'Acme')
      await user().type(screen.getByPlaceholderText('توضیحات برند'), 'Shoes')
      await user().type(
         screen.getByPlaceholderText('https://example.com/logo.png'),
         'https://cdn/logo.png'
      )

      await user().click(screen.getByRole('button', { name: 'ایجاد برند' }))

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalled()
      })
      expect(fetchMock.mock.calls[0][0]).toBe('/api/admin/brands')
      vi.unstubAllGlobals()
   })

   it('explains each brand field instead of leaving it bare', () => {
      vi.stubGlobal('fetch', fetchSpy())

      render(<BrandForm initialData={null} />)

      expect(
         screen.getByText('همین نام در فهرست برندها و کنار محصولات دیده می‌شود.')
      ).toBeInTheDocument()
      expect(
         screen.getByText('اختیاری؛ یک یا دو جمله دربارهٔ برند.')
      ).toBeInTheDocument()
      /* The logo field takes a URL, so it is the one field that should be
         LTR even inside this RTL form. */
      expect(
         screen.getByPlaceholderText('https://example.com/logo.png')
      ).toHaveAttribute('dir', 'ltr')

      vi.unstubAllGlobals()
   })

   it('refuses a brand name that is only whitespace', async () => {
      const fetchMock = fetchSpy()
      vi.stubGlobal('fetch', fetchMock)

      render(<BrandForm initialData={null} />)

      /* Two spaces pass a bare `min(2)` and then reach the API, which trims
         and rejects them — the user gets a generic failure for something the
         form could have caught. `trim()` runs first now. */
      await user().type(screen.getByPlaceholderText('نام برند'), ' '.repeat(3))
      await user().click(screen.getByRole('button', { name: 'ایجاد برند' }))

      await waitFor(() => {
         expect(fetchMock).not.toHaveBeenCalled()
      })
      vi.unstubAllGlobals()
   })

   it('patches an existing brand', async () => {
      const fetchMock = fetchSpy()
      vi.stubGlobal('fetch', fetchMock)

      render(
         <BrandForm
            initialData={{
               id: 'br1',
               title: 'Acme',
               description: 'Shoes',
               logo: 'https://cdn/logo.png',
            }}
         />
      )

      expect(screen.getByText('ویرایش برند')).toBeInTheDocument()
      await user().click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledWith(
            '/api/admin/brands/br1',
            expect.objectContaining({ method: 'PATCH' })
         )
      })
      vi.unstubAllGlobals()
   })

   it('reports non-OK brand save and delete responses', async () => {
      const fetchMock = fetchSpy(false)
      vi.stubGlobal('fetch', fetchMock)
      const { toast } = await import('react-hot-toast')

      render(
         <BrandForm
            initialData={{
               id: 'br1',
               title: 'Acme',
               description: 'Shoes',
               logo: '',
            }}
         />
      )

      await user().click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))
      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'خطایی رخ داد. دوباره تلاش کنید.'
         )
      })

      const destructive = present(
         screen
            .getAllByRole('button')
            .find((button) => button.className.includes('destructive'))
      )
      await user().click(destructive)
      await user().click(
         await screen.findByRole('button', { name: 'تأیید و ادامه' })
      )
      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'ابتدا مطمئن شوید هیچ محصولی از این برند استفاده نمی‌کند.'
         )
      })
      vi.unstubAllGlobals()
   })

   it('deletes a brand', async () => {
      const fetchMock = fetchSpy()
      vi.stubGlobal('fetch', fetchMock)

      render(
         <BrandForm
            initialData={{
               id: 'br1',
               title: 'Acme',
               description: 'Shoes',
               logo: 'https://cdn/l.png',
            }}
         />
      )

      await user().click(
         present(
            screen
               .getAllByRole('button')
               .find((button) => button.className.includes('destructive'))
         )
      )
      await user().click(
         screen.getByRole('button', { name: 'تأیید و ادامه' })
      )

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledWith(
            '/api/admin/brands/br1',
            expect.objectContaining({ method: 'DELETE' })
         )
      })
      vi.unstubAllGlobals()
   })
})

describe('admin CategoryForm', () => {
   it('creates a category with a description', async () => {
      const fetchMock = fetchSpy()
      vi.stubGlobal('fetch', fetchMock)

      render(<CategoryForm initialData={null} />)

      expect(
         screen.getByRole('heading', { name: 'ایجاد دسته‌بندی' })
      ).toBeInTheDocument()

      await user().type(screen.getByPlaceholderText('نام دسته‌بندی'), 'Shoes')
      await user().type(
         screen.getByPlaceholderText('توضیحات دسته‌بندی'),
         'Everyday shoes'
      )

      await user().click(
         screen.getByRole('button', { name: 'ایجاد دسته‌بندی' })
      )

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalled()
      })
      expect(fetchMock.mock.calls[0][0]).toBe('/api/admin/categories')
      expect(
         JSON.parse(present(fetchMock.mock.calls[0][1]).body as string)
      ).toMatchObject({
         title: 'Shoes',
         description: 'Everyday shoes',
      })
      vi.unstubAllGlobals()
   })

   it('renders an empty description when the category stores null', () => {
      /* `description` is nullable in the schema; the input is not. */
      render(
         <CategoryForm
            initialData={
               { id: 'c1', title: 'Shoes', description: null }
            }
         />
      )

      expect(screen.queryByDisplayValue('null')).not.toBeInTheDocument()
   })

   it('patches an existing category', async () => {
      const fetchMock = fetchSpy()
      vi.stubGlobal('fetch', fetchMock)

      render(
         <CategoryForm
            initialData={
               { id: 'c1', title: 'Shoes', description: 'b1' }
            }
         />
      )

      expect(screen.getByText('ویرایش دسته‌بندی')).toBeInTheDocument()
      await user().click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledWith(
            '/api/admin/categories/c1',
            expect.objectContaining({ method: 'PATCH' })
         )
      })
      vi.unstubAllGlobals()
   })

   it('reports non-OK category save and delete responses', async () => {
      const fetchMock = fetchSpy(false)
      vi.stubGlobal('fetch', fetchMock)
      const { toast } = await import('react-hot-toast')

      render(
         <CategoryForm
            initialData={
               { id: 'c1', title: 'Shoes', description: 'b1' }
            }
         />
      )

      await user().click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))
      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'خطایی رخ داد. دوباره تلاش کنید.'
         )
      })

      const destructive = present(
         screen
            .getAllByRole('button')
            .find((button) => button.className.includes('destructive'))
      )
      await user().click(destructive)
      await user().click(
         await screen.findByRole('button', { name: 'تأیید و ادامه' })
      )
      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'ابتدا مطمئن شوید هیچ محصولی در این دسته‌بندی قرار ندارد.'
         )
      })
      vi.unstubAllGlobals()
   })

   it('hides the edited subtree in the parent select of a nested node', async () => {
      const tree = [
         {
            id: 'r0',
            parentId: null,
            sortOrder: 0,
            title: 'ریشهٔ بازدید',
            depth: 0,
            productCount: 0,
            isActive: true,
            children: [
               {
                  id: 'd1',
                  parentId: 'r0',
                  sortOrder: 0,
                  title: 'شاخهٔ خالی',
                  depth: 1,
                  productCount: 0,
                  isActive: true,
                  children: [],
               },
            ],
         },
         {
            id: 'r1',
            parentId: null,
            sortOrder: 1,
            title: 'ریشه',
            depth: 0,
            productCount: 0,
            isActive: true,
            children: [
               {
                  id: 'c1',
                  parentId: 'r1',
                  sortOrder: 0,
                  title: 'والد',
                  depth: 1,
                  productCount: 0,
                  isActive: true,
                  children: [
                     {
                        id: 'gc1',
                        parentId: 'c1',
                        sortOrder: 0,
                        title: 'فرزند',
                        depth: 2,
                        productCount: 0,
                        isActive: true,
                        children: [],
                     },
                  ],
               },
               {
                  id: 'c2',
                  parentId: 'r1',
                  sortOrder: 1,
                  title: 'برادر',
                  depth: 1,
                  productCount: 0,
                  isActive: true,
                  children: [],
               },
            ],
         },
      ] as never[]

      render(
         <CategoryForm
            initialData={
               {
                  id: 'c1',
                  title: 'والد',
                  description: 'd',
                  parentId: 'r1',
                  sortOrder: 0,
                  isActive: true,
               }
            }
            tree={tree as never}
         />
      )

      /* c1 and its child are hidden; the unrelated subtree stays offered. */
      await user().click(
         screen.getByRole('combobox', { name: 'دستهٔ والد' })
      )
      const options = await screen.findAllByRole('option')

      expect(options.map((option) => option.textContent)).toEqual([
         'بدون والد (دستهٔ اصلی)',
         'ریشهٔ بازدید',
         '— شاخهٔ خالی',
         'ریشه',
         '— برادر',
      ])
      vi.unstubAllGlobals()
   })

   it('moves the category to the root by picking the root option', async () => {
      const fetchMock = fetchSpy()
      vi.stubGlobal('fetch', fetchMock)
      const tree = [
         {
            id: 'r1',
            parentId: null,
            sortOrder: 0,
            title: 'ریشه',
            depth: 0,
            productCount: 0,
            isActive: true,
            children: [
               {
                  id: 'c1',
                  parentId: 'r1',
                  sortOrder: 0,
                  title: 'فرزند',
                  depth: 1,
                  productCount: 0,
                  isActive: true,
                  children: [],
               },
            ],
         },
      ] as never[]

      render(
         <CategoryForm
            initialData={
               {
                  id: 'c1',
                  title: 'فرزند',
                  description: 'd',
                  parentId: 'r1',
                  sortOrder: 0,
                  isActive: true,
               }
            }
            tree={tree as never}
         />
      )

      await user().click(
         screen.getByRole('combobox', { name: 'دستهٔ والد' })
      )
      await user().click(
         await screen.findByRole('option', { name: 'بدون والد (دستهٔ اصلی)' })
      )
      await user().click(
         screen.getByRole('combobox', { name: 'دستهٔ والد' })
      )
      await user().click(
         await screen.findByRole('option', { name: 'ریشه' })
      )
      await user().click(
         screen.getByRole('combobox', { name: 'دستهٔ والد' })
      )
      await user().click(
         await screen.findByRole('option', { name: 'بدون والد (دستهٔ اصلی)' })
      )
      await user().click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalled()
      })
      expect(
         JSON.parse(present(fetchMock.mock.calls[0][1]).body as string)
            .parentId
      ).toBeNull()
      vi.unstubAllGlobals()
   })

   it('shows the cycle toast when the API reports CATEGORY_CYCLE', async () => {
      const fetchMock = vi.fn(() =>
         Promise.resolve(Response.json({ message: 'CATEGORY_CYCLE' }, { status: 400 }))
      )
      vi.stubGlobal('fetch', fetchMock)
      const { toast } = await import('react-hot-toast')

      render(
         <CategoryForm
            initialData={
               {
                  id: 'c1',
                  title: 'Shoes',
                  description: 'b1',
                  parentId: null,
                  sortOrder: 0,
                  isActive: true,
               }
            }
         />
      )

      await user().click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'یک دسته‌بندی نمی‌تواند فرزندِ زیر‌دستهٔ خودش شود.'
         )
      })
      vi.unstubAllGlobals()
   })

   it('reports a non-JSON error response generically', async () => {
      const fetchMock = vi.fn(() =>
         Promise.resolve(
            new Response('<html>oops</html>', {
               status: 500,
               headers: { 'Content-Type': 'text/html' },
            })
         )
      )
      vi.stubGlobal('fetch', fetchMock)
      const { toast } = await import('react-hot-toast')

      render(
         <CategoryForm
            initialData={
               {
                  id: 'c1',
                  title: 'Shoes',
                  description: 'b1',
                  parentId: null,
                  sortOrder: 0,
                  isActive: true,
               }
            }
         />
      )

      await user().click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'خطایی رخ داد. دوباره تلاش کنید.'
         )
      })
      vi.unstubAllGlobals()
   })

   it('deletes a category', async () => {
      const fetchMock = fetchSpy()
      vi.stubGlobal('fetch', fetchMock)

      render(
         <CategoryForm
            initialData={
               { id: 'c1', title: 'Shoes', description: 'b1' }
            }
         />
      )

      await user().click(
         present(
            screen
               .getAllByRole('button')
               .find((button) => button.className.includes('destructive'))
         )
      )
      await user().click(
         screen.getByRole('button', { name: 'تأیید و ادامه' })
      )

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledWith(
            '/api/admin/categories/c1',
            expect.objectContaining({ method: 'DELETE' })
         )
      })
      vi.unstubAllGlobals()
   })
})

describe('admin ProductForm', () => {
   const categories = [{ id: 'c1', title: 'Shoes' }]
   const brands = [{ id: 'br1', title: 'Acme' }]

   it('creates a product', async () => {
      const fetchMock = fetchSpy()
      vi.stubGlobal('fetch', fetchMock)

      render(
         <ProductForm
            categories={categories as never}
            brands={brands as never}
            initialData={null}
         />
      )

      expect(
         screen.getByRole('heading', { name: 'ایجاد محصول' })
      ).toBeInTheDocument()

      /* Wizard: basic → media → pricing → organization → specs → variants →
         review. */
      await user().clear(screen.getByPlaceholderText('عنوان محصول'))
      await user().type(screen.getByPlaceholderText('عنوان محصول'), 'Runner')
      await user().click(screen.getAllByRole('combobox')[0])
      await user().click(last(screen.getAllByText('Acme')))

      await user().click(screen.getByRole('button', { name: /^بعدی: / }))
      await user().click(screen.getByRole('button', { name: /^بعدی: / }))
      await user().clear(screen.getByPlaceholderText('۲۵۰۰۰۰'))
      await user().type(screen.getByPlaceholderText('۲۵۰۰۰۰'), '20')

      await user().click(screen.getByRole('button', { name: /^بعدی: / }))
      await user().click(screen.getByRole('checkbox', { name: 'Shoes' }))

      await user().click(screen.getByRole('button', { name: /^بعدی: / }))
      /* organization → specs (the definitions fetch fires here) → variants →
         review. */
      await user().click(screen.getByRole('button', { name: /^بعدی: / }))
      await user().click(screen.getByRole('button', { name: /^بعدی: / }))
      await user().click(
         screen.getByRole('button', { name: 'ذخیره و انتشار' })
      )

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalled()
      })
      /* Call #0 is the specs step's definitions fetch; the save is last. */
      expect(last(fetchMock.mock.calls)[0]).toBe('/api/admin/products')
      vi.unstubAllGlobals()
   })

   it('renders an empty description when the product stores null', () => {
      render(
         <ProductForm
            categories={categories as never}
            brands={brands as never}
            initialData={
               {
                  id: 'p1',
                  title: 'Runner',
                  description: null,
                  images: [],
                  categories: [{ id: 'c1', title: 'Shoes' }],
                  brandId: 'br1',
                  price: 10,
                  discount: 0,
                  stock: 1,
               }
            }
         />
      )

      expect(screen.queryByDisplayValue('null')).not.toBeInTheDocument()
   })

   it('patches an existing product', async () => {
      const fetchMock = fetchSpy()
      vi.stubGlobal('fetch', fetchMock)

      render(
         <ProductForm
            categories={categories as never}
            brands={brands as never}
            initialData={
               {
                  id: 'p1',
                  title: 'Runner',
                  description: 'Fast',
                  price: 20,
                  discount: 0,
                  stock: 3,
                  images: ['https://cdn/p.png'],
                  categories,
                  categoryId: 'c1',
                  brandId: 'br1',
                  isAvailable: true,
                  isFeatured: false,
               }
            }
         />
      )

      expect(screen.getByText('ویرایش محصول')).toBeInTheDocument()

      /* Walk the wizard to the review step; the save button lives there.
         Six steps since T5 split «تنوع‌ها» out of «مشخصات». */
      for (let index = 0; index < 6; index += 1) {
         await user().click(screen.getByRole('button', { name: /^بعدی: / }))
         await waitFor(() => {
            expect(screen.queryAllByRole('button', { name: /^بعدی: / })).toHaveLength(
               index === 5 ? 0 : 1
            )
         })
      }
      await user().click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledWith(
            '/api/admin/products/p1',
            expect.objectContaining({ method: 'PATCH' })
         )
      })
      vi.unstubAllGlobals()
   })

   it('handles non-OK save/delete and archived product deletion on ProductForm', async () => {
      const { toast } = await import('react-hot-toast')
      vi.stubGlobal(
         'fetch',
         vi
            .fn()
            /* 1 — brand quick-create */
            .mockResolvedValueOnce(
               Response.json({ id: 'br2', title: 'Nova', created: true })
            )
            /* 2 — the category quick-create network failure */
            .mockRejectedValueOnce(new Error('offline'))
            /* 2b — the category quick-create success */
            .mockResolvedValueOnce(
               Response.json({ id: 'c3', title: 'Hats', created: true })
            )
            /* 3, 4 — the save POST and the definitions GET fail */
            .mockResolvedValueOnce(new Response('{}', { status: 500 }))
            .mockResolvedValueOnce(new Response('{}', { status: 500 }))
            /* 5 — the first delete attempt fails */
            .mockResolvedValueOnce(new Response('{}', { status: 500 }))
            /* 6 — the archived delete */
            .mockResolvedValueOnce(
               Response.json({ archived: true }, { status: 200 })
            )
      )

      render(
         <ProductForm
            categories={categories as never}
            brands={brands as never}
            initialData={
               {
                  id: 'p1',
                  title: 'Runner',
                  description: 'Fast',
                  price: 20,
                  discount: 0,
                  stock: 3,
                  images: [],
                  categories: [],
                  categoryId: 'c1',
                  brandId: 'br1',
                  isAvailable: true,
                  isFeatured: false,
               }
            }
         />
      )

      /* Quick-creating a brand calls onBrandCreated → router.refresh. */
      await user().click(screen.getByRole('button', { name: /برند جدید/ }))
      await user().type(await screen.findByLabelText('نام برند'), 'Nova')
      await user().click(
         screen.getByRole('button', { name: 'ساخت و انتخاب برند' })
      )
      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith(
            'برند ایجاد شد و انتخاب شد.'
         )
      })

      for (let index = 0; index < 3; index += 1) {
         await user().click(screen.getByRole('button', { name: /^بعدی: / }))
      }
      /* The organisation step requires one category before review unlocks. */
      await user().click(screen.getByRole('checkbox', { name: 'Shoes' }))
      /* A network failure in the category quick-create dialog toasts too. */
      await user().click(
         screen.getByRole('button', { name: /دسته‌بندی جدید/ })
      )
      await user().type(await screen.findByLabelText('عنوان'), 'Hats')
      await user().click(screen.getByRole('button', { name: 'ایجاد' }))
      await waitFor(() => { expect(toast.error).toHaveBeenCalled() })
      /* The dialog stays open with the rejected value. */
      await user().click(screen.getByRole('button', { name: 'انصراف' }))
      /* A successful category quick-create runs onCategoryCreated →
         router.refresh and checks the new id. */
      await user().click(
         screen.getByRole('button', { name: /دسته‌بندی جدید/ })
      )
      await user().type(await screen.findByLabelText('عنوان'), 'Hats')
      await user().click(screen.getByRole('button', { name: 'ایجاد' }))
      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith(
            'دسته‌بندی ایجاد شد و انتخاب شد.'
         )
      })
      /* organization → specs (the definitions fetch eats the first 500) */
      await user().click(screen.getByRole('button', { name: /^بعدی: / }))
      /* specs → variants → review */
      await user().click(screen.getByRole('button', { name: /^بعدی: / }))
      await user().click(screen.getByRole('button', { name: /^بعدی: / }))
      await user().click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))
      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'خطایی رخ داد. دوباره تلاش کنید.'
         )
      })

      /* Delete sits behind the header's ⋯ menu; the confirm button names the
         action. A rejected delete stays on the page with the generic error. */
      const openDelete = async () => {
         await user().click(
            screen.getByRole('button', { name: 'عملیات بیشتر' })
         )
         await user().click(
            screen.getByRole('menuitem', { name: /حذف محصول/ })
         )
      }

      await openDelete()
      await user().click(
         await screen.findByRole('button', {
            name: 'حذف محصول',
            hidden: true,
         })
      )
      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'خطایی رخ داد. دوباره تلاش کنید.'
         )
      })

      await openDelete()
      await user().click(
         await screen.findByRole('button', {
            name: 'حذف محصول',
            hidden: true,
         })
      )
      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith(
            'محصول برای حفظ سوابق سفارش‌ها بایگانی شد.'
         )
      })
      vi.unstubAllGlobals()
   })

   it('deletes a product', async () => {
      const fetchMock = fetchSpy()
      vi.stubGlobal('fetch', fetchMock)

      render(
         <ProductForm
            categories={categories as never}
            brands={brands as never}
            initialData={
               {
                  id: 'p1',
                  title: 'Runner',
                  description: 'Fast',
                  price: 20,
                  discount: 0,
                  stock: 3,
                  images: [],
                  categories,
                  categoryId: 'c1',
                  brandId: 'br1',
                  isAvailable: true,
                  isFeatured: false,
               }
            }
         />
      )

      /* Delete lives behind the header's ⋯ menu now, and the confirm button
         names the action instead of saying «تأیید و ادامه». */
      await user().click(
         screen.getByRole('button', { name: 'عملیات بیشتر' })
      )
      await user().click(screen.getByRole('menuitem', { name: /حذف محصول/ }))
      await user().click(
         screen.getByRole('button', { name: 'حذف محصول', hidden: true })
      )

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledWith(
            '/api/admin/products/p1',
            expect.objectContaining({ method: 'DELETE' })
         )
      })
      vi.unstubAllGlobals()
   })
})

describe('ImageUpload widgets', () => {
   it('lists the current images and removes one', () => {
      const onRemove = vi.fn()

      render(
         <AdminImageUpload
            value={['https://cdn/a.png']}
            onChange={vi.fn()}
            onRemove={onRemove}
         />
      )

      fireEvent.click(screen.getAllByRole('button')[0])

      expect(onRemove).toHaveBeenCalledWith('https://cdn/a.png')
      return Promise.resolve()
   })

   it('opens the widget and forwards a safe Cloudinary upload while ignoring unsafe hosts/SVGs', () => {
      const onChange = vi.fn()

      render(
         <AdminImageUpload value={[]} onChange={onChange} onRemove={vi.fn()} />
      )

      fireEvent.click(screen.getByRole('button', { name: /بارگذاری تصویر/i }))
      expect(widgetState.opens).toBe(1)

      widgetState.onSuccess?.({ info: { secure_url: 'https://cdn/evil.svg' } })
      expect(onChange).not.toHaveBeenCalled()

      widgetState.onSuccess?.({
         info: {
            secure_url:
               'https://res.cloudinary.com/demo/image/upload/v1/new.png',
         },
      })
      expect(onChange).toHaveBeenCalledWith(
         'https://res.cloudinary.com/demo/image/upload/v1/new.png'
      )
   })

   it('ignores a result without a secure url', () => {
      const onChange = vi.fn()

      render(
         <AdminImageUpload value={[]} onChange={onChange} onRemove={vi.fn()} />
      )

      widgetState.onSuccess?.({ info: {} })
      widgetState.onSuccess?.()

      expect(onChange).not.toHaveBeenCalled()
   })

   it.each([
      ['admin', AdminImageUpload],
      ['storefront', StoreImageUpload],
   ])(
      'renders a disabled button instead of crashing when no store is configured (%s widget)',
      (_label, Widget) => {
         vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', '')
         vi.stubEnv('NEXT_PUBLIC_BLOB_UPLOAD', '')
         vi.stubEnv('BLOB_READ_WRITE_TOKEN', '')

         try {
            render(<Widget value={[]} onChange={vi.fn()} onRemove={vi.fn()} />)

            const fallback = screen.getByRole('button', {
               name: /آپلود تصویر غیرفعال/,
            })
            expect(fallback).toBeDisabled()
            expect(fallback).toHaveAttribute(
               'title',
               'BLOB_READ_WRITE_TOKEN | NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME'
            )
            expect(widgetState.opens).toBe(0)
         } finally {
            vi.unstubAllEnvs()
         }
      }
   )

   describe('Vercel Blob', () => {
      const blobUrl =
         'https://store1.public.blob.vercel-storage.com/avalunashop/abc12345.png'

      afterEach(() => {
         vi.unstubAllEnvs()
      })

      it('offers Blob when its token exists, even with no Cloudinary cloud', async () => {
         vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_store_secret')
         vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', '')
         uploadMock.mockResolvedValue({ url: blobUrl })

         const onChange = vi.fn()
         render(<AdminImageUpload value={[]} onChange={onChange} onRemove={vi.fn()} />)

         pickFile()

         await waitFor(() => {
            expect(onChange).toHaveBeenCalledWith(blobUrl)
         })
         expect(uploadMock).toHaveBeenCalledTimes(1)
         /* The key was built in the browser and sent whole-file, not base64. */
         const [pathname, file, options] = uploadMock.mock.calls[0]
         expect(String(pathname).startsWith('avalunashop/')).toBe(true)
         expect(String(pathname).endsWith('.png')).toBe(true)
         expect(file).toBeInstanceOf(File)
         expect(options).toMatchObject({
            access: 'public',
            handleUploadUrl: '/api/admin/uploads/blob',
         })
      })

      it('shows a picker when both destinations exist, and Blob is the default', () => {
         vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_store_secret')

         render(<AdminImageUpload value={[]} onChange={vi.fn()} onRemove={vi.fn()} />)

         expect(screen.getByLabelText('مقصد آپلود')).toBeInTheDocument()
         expect(document.querySelector('input[type="file"]')).not.toBeNull()
      })

      it('switches to Cloudinary from the picker', () => {
         vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_store_secret')

         render(<AdminImageUpload value={[]} onChange={vi.fn()} onRemove={vi.fn()} />)

         fireEvent.change(screen.getByLabelText('مقصد آپلود'), {
            target: { value: 'cloudinary' },
         })

         /* The Blob file input is gone; the widget's button is what remains. */
         expect(document.querySelector('input[type="file"]')).toBeNull()
         fireEvent.click(screen.getByRole('button', { name: /بارگذاری تصویر/ }))
         expect(widgetState.opens).toBe(1)
      })

      it('reports a refusal from the route instead of silently doing nothing', async () => {
         vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_store_secret')
         vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', '')
         uploadMock.mockRejectedValue(
            new Error('BLOB_CREDENTIALS_NOT_CONFIGURED')
         )

         render(<AdminImageUpload value={[]} onChange={vi.fn()} onRemove={vi.fn()} />)

         pickFile()

         expect(
            await screen.findByRole('alert')
         ).toHaveTextContent('Blob هنوز به این پروژه وصل نشده است')
      })

      it('refuses a file that is too large before any request', async () => {
         vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_store_secret')
         vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', '')

         render(<AdminImageUpload value={[]} onChange={vi.fn()} onRemove={vi.fn()} />)

         const big = new File(['x'], 'big.png', { type: 'image/png' })
         Object.defineProperty(big, 'size', { value: 6 * 1024 * 1024 })
         fireEvent.change(blobFileInput(), { target: { files: [big] } })

         expect(await screen.findByRole('alert')).toHaveTextContent(
            'حجم تصویر بیشتر از حد مجاز است'
         )
         expect(uploadMock).not.toHaveBeenCalled()
      })

      it('reports a generic failure when the SDK throws something opaque', async () => {
         vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_store_secret')
         vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', '')
         uploadMock.mockRejectedValue('not an Error')

         render(<AdminImageUpload value={[]} onChange={vi.fn()} onRemove={vi.fn()} />)

         pickFile()

         expect(await screen.findByRole('alert')).toHaveTextContent(
            'آپلود انجام نشد'
         )
      })

      it('reports the unsupported-format refusal from the route', async () => {
         vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_store_secret')
         vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', '')
         uploadMock.mockRejectedValue(new Error('UNSUPPORTED_IMAGE_FORMAT'))

         render(<AdminImageUpload value={[]} onChange={vi.fn()} onRemove={vi.fn()} />)

         pickFile()

         expect(await screen.findByRole('alert')).toHaveTextContent(
            'فرمت این تصویر پشتیبانی نمی‌شود'
         )
      })

      it('opens the file picker from the button', () => {
         vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_store_secret')
         vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', '')

         render(<AdminImageUpload value={[]} onChange={vi.fn()} onRemove={vi.fn()} />)

         const click = vi.spyOn(blobFileInput(), 'click')

         fireEvent.click(screen.getByRole('button', { name: /بارگذاری تصویر/ }))

         expect(click).toHaveBeenCalledTimes(1)
      })

      it('sends no contentType when the browser typed the file as empty', async () => {
         vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_store_secret')
         vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', '')
         uploadMock.mockResolvedValue({
            url: 'https://store1.public.blob.vercel-storage.com/avalunashop/abc12345.png',
         })

         render(<AdminImageUpload value={[]} onChange={vi.fn()} onRemove={vi.fn()} />)

         pickFile('photo.png', '')

         await waitFor(() => {
            expect(uploadMock).toHaveBeenCalledTimes(1)
         })
         const options = uploadMock.mock.calls[0][2]
         expect(options).toMatchObject({ contentType: undefined })
      })

      it('ignores a cancelled picker, which fires change with no file', () => {
         vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_store_secret')
         vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', '')

         render(<AdminImageUpload value={[]} onChange={vi.fn()} onRemove={vi.fn()} />)

         fireEvent.change(blobFileInput(), { target: { files: [] } })

         expect(uploadMock).not.toHaveBeenCalled()
         expect(screen.queryByRole('alert')).toBeNull()
      })

      it('refuses an unsafe URL the store hands back', async () => {
         vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_store_secret')
         vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', '')
         uploadMock.mockResolvedValue({ url: 'https://evil.test/a.png' })

         const onChange = vi.fn()
         render(<AdminImageUpload value={[]} onChange={onChange} onRemove={vi.fn()} />)

         pickFile()

         expect(await screen.findByRole('alert')).toBeInTheDocument()
         expect(onChange).not.toHaveBeenCalled()
      })
   })

   it('the storefront widget behaves the same way', () => {
      const onChange = vi.fn()
      const onRemove = vi.fn()

      render(
         <StoreImageUpload
            value={['https://res.cloudinary.com/demo/image/upload/v1/a.png']}
            onChange={onChange}
            onRemove={onRemove}
         />
      )

      fireEvent.click(last(screen.getAllByRole('button')))
      expect(widgetState.opens).toBe(1)
      widgetState.onSuccess?.({ info: { secure_url: 'https://cdn/store.svg' } })
      expect(onChange).not.toHaveBeenCalled()
      widgetState.onSuccess?.({
         info: {
            secure_url:
               'https://res.cloudinary.com/demo/image/upload/v1/store.png',
         },
      })
      expect(onChange).toHaveBeenCalledWith(
         'https://res.cloudinary.com/demo/image/upload/v1/store.png'
      )
   })
})

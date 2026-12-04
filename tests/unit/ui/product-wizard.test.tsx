import { ProductForm } from '@/app/admin/(dashboard)/products/[productId]/components/product-form'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { routerMock } from '../support/navigation'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return {
      ...actual,
      ...navigation,
      useParams: () => ({ productId: 'p1' }),
   }
})
vi.mock('react-hot-toast', () => ({
   toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

const user = () => userEvent.setup({ pointerEventsCheck: 0 })

const categories = [{ id: 'c1', title: 'Shoes' }] as never[]
const brands = [{ id: 'br1', title: 'Acme' }] as never[]

const existing = {
   id: 'p1',
   title: 'Runner',
   description: 'Fast shoe',
   keywords: ['کفش'],
   images: ['https://cdn.example.com/a.png'],
   price: 20_000,
   discount: 1000,
   stock: 3,
   isAvailable: true,
   isFeatured: true,
   isFastDelivery: true,
   isPhysical: false,
   categories: [{ id: 'c1', title: 'Shoes' }],
   brand: { id: 'br1', title: 'Acme' },
   brandId: 'br1',
} as never

const fetchMock = (responses: (() => Promise<Response>)[]) => {
   const fetch = vi.fn(
      async (_url: string, _init?: RequestInit): Promise<Response> => {
         const next = responses.shift()
         if (!next) throw new Error('unexpected fetch call')
         return next()
      }
   )

   vi.stubGlobal('fetch', fetch)
   return fetch
}
const okResponse = () => Promise.resolve(new Response('{}', { status: 200 }))
const okJson = () =>
   Promise.resolve(
      Response.json({ id: 'p1' }, {
         status: 200,
         headers: { 'Content-Type': 'application/json' },
      })
   )

const bodyOf = (init?: RequestInit) =>
   JSON.parse((init?.body ?? 'null') as string)

const renderCreate = () =>
   render(
      <ProductForm categories={categories} brands={brands} initialData={null} />
   )
const renderEdit = () =>
   render(
      <ProductForm
         categories={categories}
         brands={brands}
         initialData={existing}
      />
   )
const goToReview = async () => {
   await user().click(
      screen.getByRole('button', { name: 'بازبینی و انتشار' })
   )
}

afterEach(() => {
   vi.unstubAllGlobals()
   routerMock.push.mockClear()
})

describe('ProductForm wizard mechanics', () => {
   it('blocks advancing past an invalid step', async () => {
      const fetch = fetchMock([])

      renderCreate()
      await user().click(
         screen.getByRole('button', { name: 'مرحله بعد' })
      )

      expect(screen.getByPlaceholderText('عنوان محصول')).toBeInTheDocument()
      expect(fetch).not.toHaveBeenCalled()
   })

   it('jumps to the failing step when publishing an invalid review', async () => {
      const fetch = fetchMock([])

      renderCreate()
      await goToReview()
      await user().click(
         screen.getByRole('button', { name: 'ذخیره و انتشار' })
      )

      expect(screen.getByPlaceholderText('عنوان محصول')).toBeInTheDocument()
      expect(fetch).not.toHaveBeenCalled()
   })

   it('jumps to the failing step when saving a draft of an invalid review', async () => {
      const fetch = fetchMock([])

      renderCreate()
      await goToReview()
      await user().click(
         screen.getByRole('button', { name: 'ذخیره پیش‌نویس' })
      )

      expect(screen.getByPlaceholderText('عنوان محصول')).toBeInTheDocument()
      expect(fetch).not.toHaveBeenCalled()
   })

   it('navigates with the back button and the stepper pills', async () => {
      renderEdit()

      await user().click(
         screen.getByRole('button', { name: 'قیمت و موجودی' })
      )

      expect(screen.getByPlaceholderText('۲۵۰۰۰۰')).toBeInTheDocument()

      await user().click(
         screen.getByRole('button', { name: 'مرحله قبل' })
      )

      expect(screen.getByText('تصاویر محصول')).toBeInTheDocument()
   })

   it('jumps to a step from each review edit button', async () => {
      renderEdit()
      await goToReview()

      const labels = ['ویرایش', 'ویرایش', 'ویرایش', 'ویرایش', 'ویرایش']
      const buttons = screen.getAllByRole('button', { name: 'ویرایش' })

      expect(buttons).toHaveLength(labels.length)

      await user().click(buttons[0])
      expect(screen.getByPlaceholderText('عنوان محصول')).toBeInTheDocument()

      await goToReview()
      await user().click(screen.getAllByRole('button', { name: 'ویرایش' })[1])
      expect(screen.getByText('تصاویر محصول')).toBeInTheDocument()

      await goToReview()
      await user().click(screen.getAllByRole('button', { name: 'ویرایش' })[2])
      expect(screen.getByPlaceholderText('۲۵۰۰۰۰')).toBeInTheDocument()

      await goToReview()
      await user().click(screen.getAllByRole('button', { name: 'ویرایش' })[3])
      expect(screen.getByText('Shoes')).toBeInTheDocument()

      await goToReview()
      await user().click(screen.getAllByRole('button', { name: 'ویرایش' })[4])
      expect(
         screen.getByRole('button', { name: /مشخصهٔ جدید/ })
      ).toBeInTheDocument()
   })

   it('publishes an existing product from the review step', async () => {
      const fetch = fetchMock([okJson])
      const { toast } = await import('react-hot-toast')

      renderEdit()
      await goToReview()
      await user().click(
         screen.getByRole('button', { name: 'ذخیره تغییرات' })
      )

      await waitFor(() => {
         expect(fetch).toHaveBeenCalled()
      })
      expect(fetch.mock.calls[0][0]).toEqual('/api/admin/products/p1')
      expect(fetch.mock.calls[0][1]?.method).toEqual('PATCH')
      expect(bodyOf(fetch.mock.calls[0][1])).toMatchObject({
         title: 'Runner',
         price: 20_000,
         isAvailable: true,
         isPhysical: false,
      })
      expect(routerMock.push).toHaveBeenCalledWith('/admin/products')
      expect(toast.success).toHaveBeenCalledWith('محصول به‌روزرسانی شد.')
   })

   it('saves a draft from the review step', async () => {
      const fetch = fetchMock([okJson])
      const { toast } = await import('react-hot-toast')

      renderEdit()
      await goToReview()
      await user().click(
         screen.getByRole('button', { name: 'ذخیره پیش‌نویس' })
      )

      await waitFor(() => {
         expect(fetch).toHaveBeenCalled()
      })
      expect(bodyOf(fetch.mock.calls[0][1]).isAvailable).toBe(false)
      expect(bodyOf(fetch.mock.calls[0][1]).status).toBe('DRAFT')
      expect(toast.success).toHaveBeenCalledWith('پیش‌نویس ذخیره شد.')
   })

   it('submits the form on Enter from a text field', async () => {
      const fetch = fetchMock([okJson])

      const { container } = renderEdit()
      await goToReview()
      const form = container.querySelector('form')

      if (!form) throw new Error('expected the form to be rendered')
      fireEvent.submit(form)

      await waitFor(() => {
         expect(fetch).toHaveBeenCalled()
      })
      expect(bodyOf(fetch.mock.calls[0][1]).isAvailable).toBe(true)
   })

   it('routes an Enter-submit on a non-final step through the next handler', async () => {
      const fetch = fetchMock([])

      /* The create form starts on the basic step with an empty title; the
         raw form submit must go through handleNext (which then refuses to
         advance) instead of publishing. */
      const { container } = renderCreate()
      const form = container.querySelector('form')

      if (!form) throw new Error('expected the form to be rendered')
      fireEvent.submit(form)

      await waitFor(() => {
         expect(fetch).not.toHaveBeenCalled()
      })
      expect(screen.getByRole('button', { name: 'بازبینی و انتشار' })).toBeInTheDocument()
   })

   it('creates a product with deduped keywords through the whole wizard', async () => {
      const fetch = fetchMock([
         /* the specs step loads the category definitions on mount */
         () => Promise.resolve(Response.json([])),
         okResponse,
      ])

      renderCreate()

      await user().type(screen.getByPlaceholderText('عنوان محصول'), 'Runner')
      await user().type(
         screen.getByPlaceholderText('با ویرگول جدا کنید؛ مثل هدفون، بلوتوث'),
         'کفش, ورزش, کفش'
      )
      await user().click(screen.getAllByRole('combobox')[0])
      await user().click(
         await screen.findByRole('option', { name: 'Acme' })
      )

      await user().click(
         screen.getByRole('button', { name: 'مرحله بعد' })
      )
      await user().click(
         screen.getByRole('button', { name: 'مرحله بعد' })
      )
      await user().clear(screen.getByPlaceholderText('۲۵۰۰۰۰'))
      await user().type(screen.getByPlaceholderText('۲۵۰۰۰۰'), '20')

      await user().click(
         screen.getByRole('button', { name: 'مرحله بعد' })
      )
      await user().click(screen.getByRole('checkbox', { name: 'Shoes' }))

      /* organization → specs: the step mounts and loads definitions. */
      await user().click(
         screen.getByRole('button', { name: 'مرحله بعد' })
      )
      expect(
         await screen.findByRole('button', { name: /مشخصهٔ جدید/ })
      ).toBeInTheDocument()

      /* specs → review */
      await user().click(
         screen.getByRole('button', { name: 'مرحله بعد' })
      )
      expect(screen.getByText('بازبینی نهایی')).toBeInTheDocument()

      await user().click(
         screen.getByRole('button', { name: 'ذخیره و انتشار' })
      )

      await waitFor(() => {
         expect(fetch).toHaveBeenCalledTimes(2)
      })
      const body = bodyOf(fetch.mock.calls[1][1])

      expect(body.keywords).toEqual(['کفش', 'ورزش'])
      expect(body.isAvailable).toBe(true)
      expect(body.status).toBe('PUBLISHED')
      expect(body.attributeValues).toEqual([])
      expect(body.options).toEqual([])
      expect(body.variants).toEqual([])
   })
})

describe('ProductForm required-attributes gate', () => {
   it('blocks publish on 422, names the specs and jumps to the specs step', async () => {
      const { toast } = await import('react-hot-toast')
      const fetch = fetchMock([
         () =>
            Promise.resolve(
               Response.json(
                  {
                     message: 'REQUIRED_ATTRIBUTES_MISSING',
                     missing: ['وزن'],
                  },
                  { status: 422 }
               )
            ),
         /* landing on the specs step fires the definitions fetch */
         () => Promise.resolve(Response.json([])),
      ])

      renderEdit()
      await goToReview()
      await user().click(
         screen.getByRole('button', { name: 'ذخیره تغییرات' })
      )

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'امکان انتشار وجود ندارد؛ مشخصات اجباری ناقص است: وزن'
         )
      })
      expect(
         await screen.findByRole('button', { name: /مشخصهٔ جدید/ })
      ).toBeInTheDocument()
      expect(routerMock.push).not.toHaveBeenCalled()
      expect(fetch).toHaveBeenCalledTimes(2)
   })

   it('falls back to the generic error on a 422 without details', async () => {
      const { toast } = await import('react-hot-toast')
      const fetch = fetchMock([
         () =>
            Promise.resolve(
               new Response('not json', { status: 422 })
            ),
      ])

      renderEdit()
      await goToReview()
      await user().click(
         screen.getByRole('button', { name: 'ذخیره تغییرات' })
      )

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'خطایی رخ داد. دوباره تلاش کنید.'
         )
      })
      expect(routerMock.push).not.toHaveBeenCalled()
      expect(fetch).toHaveBeenCalledTimes(1)
   })
})

describe('ProductForm specs hydration', () => {
   const catalog = {
      ...(existing as object),
      status: 'PUBLISHED',
      options: [
         {
            id: 'ax1',
            title: 'رنگ',
            values: [
               {
                  id: 'v1',
                  value: 'مشکی',
                  colorCode: null,
                  sortOrder: 0,
               },
            ],
         },
      ],
      variants: [
         {
            id: 'var1',
            sku: 'SKU-1',
            price: 25_000,
            discount: 0,
            stock: 4,
            isAvailable: true,
            optionValues: [
               {
                  optionValue: {
                     id: 'v1',
                     value: 'مشکی',
                     option: { id: 'ax1' },
                  },
               },
            ],
         },
      ],
      attributeValues: [
         {
            definitionId: 'd1',
            valueText: 'ABS',
            valueNumber: null,
            valueBoolean: null,
            valueDate: null,
            option: null,
         },
      ],
   } as never

   it('prefills axes, matrix rows and attribute drafts', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json([
                  {
                     id: 'd1',
                     name: 'جنس',
                     type: 'TEXT',
                     unit: null,
                     isFilterable: false,
                     isRequired: false,
                     isActive: true,
                     showOnProductPage: true,
                     options: [],
                     categories: [
                        { categoryId: 'c1', isRequired: false },
                     ],
                  },
               ])
            )
         )
      )

      render(
         <ProductForm
            categories={categories}
            brands={brands}
            initialData={catalog}
         />
      )

      await user().click(
         screen.getByRole('button', { name: 'مشخصات و تنوع' })
      )

      expect(await screen.findByLabelText('جنس')).toHaveValue('ABS')
      expect(
         screen.getByLabelText('عنوان محور، مثل رنگ')
      ).toHaveValue('رنگ')
      expect(
         screen.getByLabelText('مقدار، مثل مشکی')
      ).toHaveValue('مشکی')
      expect(screen.getByLabelText('کد محصول')).toHaveValue('SKU-1')
      expect(screen.getByLabelText('قیمت')).toHaveValue(25_000)
      expect(
         screen.getByLabelText('موجودی انبار')
      ).toHaveValue(4)
      expect(screen.getByRole('table')).toBeInTheDocument()
   })
})

describe('ProductForm draft jump targets', () => {
   it('jumps to the pricing step when only pricing is invalid', async () => {
      const fetch = fetchMock([])

      renderCreate()

      await user().type(screen.getByPlaceholderText('عنوان محصول'), 'Runner')
      await user().click(screen.getAllByRole('combobox')[0])
      await user().click(
         await screen.findByRole('option', { name: 'Acme' })
      )
      await goToReview()
      await user().click(
         screen.getByRole('button', { name: 'ذخیره و انتشار' })
      )

      /* Brand and title are valid, so the wizard lands on pricing. */
      expect(
         await screen.findByPlaceholderText('۲۵۰۰۰۰')
      ).toBeInTheDocument()
      expect(fetch).not.toHaveBeenCalled()
   })

   it('jumps to organization when only categories are missing', async () => {
      renderCreate()

      await user().type(screen.getByPlaceholderText('عنوان محصول'), 'Runner')
      await user().click(screen.getAllByRole('combobox')[0])
      await user().click(
         await screen.findByRole('option', { name: 'Acme' })
      )
      await user().click(
         screen.getByRole('button', { name: 'مرحله بعد' })
      )
      await user().click(
         screen.getByRole('button', { name: 'مرحله بعد' })
      )
      await user().clear(screen.getByPlaceholderText('۲۵۰۰۰۰'))
      await user().type(screen.getByPlaceholderText('۲۵۰۰۰۰'), '20')

      await goToReview()
      await user().click(
         screen.getByRole('button', { name: 'ذخیره و انتشار' })
      )

      expect(await screen.findByText('Shoes')).toBeInTheDocument()
   })
})

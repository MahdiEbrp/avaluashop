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
/** The specs step loads the category attribute definitions on mount. */
const defsJson = () => Promise.resolve(Response.json([]))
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
/** Step labels as the stepper renders them, in wizard order. */
/* Typed `string[]` rather than `as const`: `goToReview` walks these in order
   and indexes forward, which a readonly literal tuple rejects. */
const STEP_LABELS: readonly string[] = [
   'اطلاعات پایه',
   'تصاویر',
   'قیمت و موجودی',
   'دسته‌بندی و نمایش',
   'مشخصات محصول',
   'تنوع‌ها',
   'بازبینی و انتشار',
]

/** The next-step button announces its destination: «بعدی: تصاویر». */
const nextButtonName = (target: string) => `بعدی: ${target}`

/**
 * Press the next-step button and wait until `label` is the step on screen.
 *
 * Each press runs `form.trigger`, which resolves asynchronously, so clicking
 * twice without waiting would press the *current* step's next button again
 * while validation is still in flight.
 */
const advanceTo = async (label: string) => {
   const current = STEP_LABELS.indexOf(label) - 1

   await user().click(
      screen.getByRole('button', { name: nextButtonName(STEP_LABELS[current + 1]) })
   )

   await waitFor(() => {
      expect(screen.getByRole('button', { name: label })).toHaveAttribute(
         'aria-current',
         'step'
      )
   })
}

/**
 * Walk the wizard to the review step.
 *
 * Forward jumps through the stepper are gated now — a pill past the furthest
 * validated step is disabled — so a test that wants the review screen has to
 * earn it the way a user does.
 */
const goToReview = async () => {
   /* Each press lands on the *next* step, so the labels to wait for are the
      ones after «اطلاعات پایه». */
   for (const label of STEP_LABELS.slice(1)) {
      await advanceTo(label)
   }
}

/**
 * The call the form made to the save endpoint.
 *
 * Walking the wizard to review fires the specs step's definitions fetch, so
 * the save request is not necessarily `calls[0]`; find it by URL instead of
 * counting requests.
 */
const saveCall = (fetch: ReturnType<typeof vi.fn>) => {
   const call = fetch.mock.calls.find(
      (entry: unknown[]) => entry[0] !== DEFS_URL
   )

   if (!call) throw new Error('expected the form to have saved')
   return call
}
const DEFS_URL = '/api/admin/attributes?categoryIds=c1'

/**
 * Walk from wherever the wizard is up to the review step.
 *
 * Used after a jump to a mid-wizard step, where the number of remaining
 * presses depends on where the jump landed.
 */
const walkToReview = async () => {
   const u = user()

   for (;;) {
      const next = screen.queryByRole('button', { name: /^بعدی: / })

      if (!next) return
      await u.click(next)
   }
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
         screen.getByRole('button', { name: nextButtonName('تصاویر') })
      )

      expect(screen.getByPlaceholderText('عنوان محصول')).toBeInTheDocument()
      expect(fetch).not.toHaveBeenCalled()
   })

   /* An invalid review is no longer reachable by clicking a pill on a fresh
      form — forward jumps are gated — but it is easy to *create* one: walk up,
      jump back to a step with review's «ویرایش», break it, then return through
      the still-reachable review pill. Publishing must notice. */
   it('jumps to the failing step when publishing an invalid review', async () => {
      const fetch = fetchMock([defsJson])

      renderEdit()
      await goToReview()
      await user().click(screen.getAllByRole('button', { name: 'ویرایش' })[0])
      await user().clear(screen.getByPlaceholderText('عنوان محصول'))
      await user().click(
         screen.getByRole('button', { name: 'بازبینی و انتشار' })
      )
      await user().click(
         screen.getByRole('button', { name: 'ذخیره تغییرات' })
      )

      expect(screen.getByPlaceholderText('عنوان محصول')).toBeInTheDocument()
      expect(fetch).toHaveBeenCalledTimes(1)
   })

   it('jumps to the failing step when saving a draft of an invalid review', async () => {
      const fetch = fetchMock([defsJson])

      renderEdit()
      await goToReview()
      await user().click(screen.getAllByRole('button', { name: 'ویرایش' })[0])
      await user().clear(screen.getByPlaceholderText('عنوان محصول'))
      await user().click(
         screen.getByRole('button', { name: 'بازبینی و انتشار' })
      )
      await user().click(
         screen.getByRole('button', { name: 'ذخیره پیش‌نویس' })
      )

      expect(screen.getByPlaceholderText('عنوان محصول')).toBeInTheDocument()
      expect(fetch).toHaveBeenCalledTimes(1)
   })

   it('gates forward pills and lets the back button walk each step', async () => {
      renderEdit()

      /* «قیمت و موجودی» is step 3 and has not been reached yet, so the pill
         must be locked rather than jumping the admin past validation. */
      expect(
         screen.getByRole('button', { name: 'قیمت و موجودی' })
      ).toBeDisabled()

      /* Earn the steps through the real next handler ... */
      await goToReview()
      expect(screen.getByText('بازبینی نهایی')).toBeInTheDocument()

      /* ... then a reached pill becomes clickable ... */
      await user().click(
         screen.getByRole('button', { name: 'قیمت و موجودی' })
      )
      expect(screen.getByPlaceholderText('۲۵۰۰۰۰')).toBeInTheDocument()

      /* ... and the back button walks one step at a time. */
      await user().click(
         screen.getByRole('button', { name: 'مرحله قبل' })
      )
      expect(screen.getByText('تصاویر محصول')).toBeInTheDocument()
   })

   it('jumps to a step from each review edit button', async () => {
      fetchMock([defsJson, defsJson, defsJson, defsJson, defsJson])
      renderEdit()
      await goToReview()

      /* Six sections: specs and variants are separate steps, so separate
         cards — each with its own «ویرایش». */
      const buttons = screen.getAllByRole('button', { name: 'ویرایش' })

      expect(buttons).toHaveLength(6)

      await user().click(buttons[0])
      expect(screen.getByPlaceholderText('عنوان محصول')).toBeInTheDocument()

      await walkToReview()
      await user().click(screen.getAllByRole('button', { name: 'ویرایش' })[1])
      expect(screen.getByText('تصاویر محصول')).toBeInTheDocument()

      await walkToReview()
      await user().click(screen.getAllByRole('button', { name: 'ویرایش' })[2])
      expect(screen.getByPlaceholderText('۲۵۰۰۰۰')).toBeInTheDocument()

      await walkToReview()
      await user().click(screen.getAllByRole('button', { name: 'ویرایش' })[3])
      expect(screen.getByText('Shoes')).toBeInTheDocument()

      await walkToReview()
      await user().click(screen.getAllByRole('button', { name: 'ویرایش' })[4])
      expect(
         screen.getByRole('button', { name: /مشخصهٔ جدید/ })
      ).toBeInTheDocument()

      await walkToReview()
      await user().click(screen.getAllByRole('button', { name: 'ویرایش' })[5])
      /* The variants step, not the specs step. */
      expect(
         screen.getByRole('button', { name: /افزودن محور تنوع/ })
      ).toBeInTheDocument()
   })

   it('saves a price typed in Persian digits', async () => {
      /* The number box used to drop these characters outright, so the field
         looked empty and the save carried whatever was there before. */
      const fetch = fetchMock([defsJson, okJson])
      renderEdit()

      await advanceTo('تصاویر')
      await advanceTo('قیمت و موجودی')

      const price = screen.getByLabelText('قیمت (تومان)')
      await user().clear(price)
      await user().type(price, '۳۵۰۰۰')

      for (const label of STEP_LABELS.slice(3)) {
         await advanceTo(label)
      }

      await user().click(
         screen.getByRole('button', { name: 'ذخیره تغییرات' })
      )

      await waitFor(() => {
         expect(fetch).toHaveBeenCalled()
      })
      expect(bodyOf(saveCall(fetch)[1] as RequestInit)).toMatchObject({
         price: 35_000,
      })
   })

   it('publishes an existing product from the review step', async () => {
      const fetch = fetchMock([defsJson, okJson])
      const { toast } = await import('react-hot-toast')

      renderEdit()
      await goToReview()
      await user().click(
         screen.getByRole('button', { name: 'ذخیره تغییرات' })
      )

      await waitFor(() => {
         expect(fetch).toHaveBeenCalled()
      })
      expect(saveCall(fetch)[0]).toEqual('/api/admin/products/p1')
      expect((saveCall(fetch)[1] as RequestInit).method).toEqual('PATCH')
      expect(bodyOf(saveCall(fetch)[1] as RequestInit)).toMatchObject({
         title: 'Runner',
         price: 20_000,
         isAvailable: true,
         isPhysical: false,
      })
      expect(routerMock.push).toHaveBeenCalledWith('/admin/products')
      expect(toast.success).toHaveBeenCalledWith('محصول به‌روزرسانی شد.')
   })

   it('saves a draft from the review step', async () => {
      const fetch = fetchMock([defsJson, okJson])
      const { toast } = await import('react-hot-toast')

      renderEdit()
      await goToReview()
      await user().click(
         screen.getByRole('button', { name: 'ذخیره پیش‌نویس' })
      )

      await waitFor(() => {
         expect(fetch).toHaveBeenCalled()
      })
      expect(bodyOf(saveCall(fetch)[1] as RequestInit).isAvailable).toBe(false)
      expect(bodyOf(saveCall(fetch)[1] as RequestInit).status).toBe('DRAFT')
      expect(toast.success).toHaveBeenCalledWith('پیش‌نویس ذخیره شد.')
   })

   it('submits the form on Enter from a text field', async () => {
      const fetch = fetchMock([defsJson, okJson])

      const { container } = renderEdit()
      await goToReview()
      const form = container.querySelector('form')

      if (!form) throw new Error('expected the form to be rendered')
      fireEvent.submit(form)

      await waitFor(() => {
         expect(fetch).toHaveBeenCalled()
      })
      expect(bodyOf(saveCall(fetch)[1] as RequestInit).isAvailable).toBe(true)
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
         screen.getByRole('button', { name: nextButtonName('تصاویر') })
      )
      await user().click(
         screen.getByRole('button', { name: nextButtonName('قیمت و موجودی') })
      )
      await user().clear(screen.getByPlaceholderText('۲۵۰۰۰۰'))
      await user().type(screen.getByPlaceholderText('۲۵۰۰۰۰'), '20')

      await user().click(
         screen.getByRole('button', { name: nextButtonName('دسته‌بندی و نمایش') })
      )
      await user().click(screen.getByRole('checkbox', { name: 'Shoes' }))

      /* organization → specs: the step mounts and loads definitions. */
      await user().click(
         screen.getByRole('button', { name: nextButtonName('مشخصات محصول') })
      )
      expect(
         await screen.findByRole('button', { name: /مشخصهٔ جدید/ })
      ).toBeInTheDocument()

      /* specs → variants → review */
      await user().click(
         screen.getByRole('button', { name: nextButtonName('تنوع‌ها') })
      )
      await user().click(
         screen.getByRole('button', { name: nextButtonName('بازبینی و انتشار') })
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
         /* walking through specs fires the definitions fetch */
         defsJson,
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
         /* landing back on the specs step fires it again */
         defsJson,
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
      /* one definitions fetch walking in, the 422, one more landing back */
      expect(fetch).toHaveBeenCalledTimes(3)
   })

   it('falls back to the generic error on a 422 without details', async () => {
      const { toast } = await import('react-hot-toast')
      const fetch = fetchMock([
         defsJson,
         () => Promise.resolve(new Response('not json', { status: 422 })),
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
      /* the walk's definitions fetch, then the save that 422'd */
      expect(fetch).toHaveBeenCalledTimes(2)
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

      /* Every step is gated, so earn «مشخصات محصول» by walking:
         basic → media → pricing → organization → specs. */
      for (const label of STEP_LABELS.slice(1, 5)) {
            await advanceTo(label)
      }

      expect(await screen.findByLabelText('جنس')).toHaveValue('ABS')

      /* The axes and the matrix live on «تنوع‌ها» now, one step further. */
      await advanceTo(STEP_LABELS[5])
      expect(
         screen.getByLabelText('عنوان محور، مثل رنگ')
      ).toHaveValue('رنگ')
      expect(
         screen.getByLabelText('مقدار، مثل مشکی')
      ).toHaveValue('مشکی')
      expect(screen.getByLabelText('کد محصول')).toHaveValue('SKU-1')
      /* A text field now (Persian digits), so the value is the string. */
      expect(screen.getByLabelText('قیمت')).toHaveValue('25000')
      expect(screen.getByLabelText('موجودی انبار')).toHaveValue('4')
      expect(screen.getByRole('table')).toBeInTheDocument()
   })
})

describe('ProductForm draft jump targets', () => {
   /* Both tests break exactly one step after reaching review, then return
      through the review pill (still reachable) and press publish. Gating means
      the break has to happen from inside the wizard, not by skipping to the
      end of an empty form. */

   it('jumps to the pricing step when only pricing is invalid', async () => {
      const fetch = fetchMock([defsJson, defsJson])

      renderEdit()
      await goToReview()
      await user().click(screen.getAllByRole('button', { name: 'ویرایش' })[2])
      await user().clear(screen.getByPlaceholderText('۲۵۰۰۰۰'))
      await user().click(
         screen.getByRole('button', { name: 'بازبینی و انتشار' })
      )
      await user().click(
         screen.getByRole('button', { name: 'ذخیره تغییرات' })
      )

      /* Everything else is valid, so the wizard lands on pricing. */
      expect(
         await screen.findByPlaceholderText('۲۵۰۰۰۰')
      ).toBeInTheDocument()
      expect(
         fetch.mock.calls.every((call: unknown[]) => call[0] === DEFS_URL)
      ).toBe(true)
   })

   it('jumps to organization when only categories are missing', async () => {
      fetchMock([defsJson, defsJson])

      renderEdit()
      await goToReview()
      await user().click(screen.getAllByRole('button', { name: 'ویرایش' })[3])
      await user().click(screen.getByRole('checkbox', { name: 'Shoes' }))
      await user().click(
         screen.getByRole('button', { name: 'بازبینی و انتشار' })
      )
      await user().click(
         screen.getByRole('button', { name: 'ذخیره تغییرات' })
      )

      expect(await screen.findByText('Shoes')).toBeInTheDocument()
   })
})

describe('ProductForm companion column', () => {
   it('mirrors the typed title, price and discount in the storefront preview', async () => {
      fetchMock([defsJson])

      renderEdit()

      /* The seed product: 20,000 with a 1,000 discount → 19,000 struck. */
      expect(
         screen.getByRole('heading', { name: 'پیش‌نمایش در فروشگاه' })
      ).toBeInTheDocument()

      const preview = screen.getByRole('article')

      expect(preview).toHaveTextContent('Runner')
      /* `formatter` renders Persian digits with the unit already appended. */
      expect(preview).toHaveTextContent('۱۹٬۰۰۰ تومان')
      expect(preview).toHaveTextContent('۲۰٬۰۰۰ تومان')
      expect(preview).toHaveTextContent('Acme')
      /* The status chip is the section header, not part of the card. */
      expect(screen.getByText('منتشرشده')).toBeInTheDocument()

      await user().clear(screen.getByPlaceholderText('عنوان محصول'))
      await user().type(screen.getByPlaceholderText('عنوان محصول'), 'کفش تازه')

      /* The preview reads the live form value, not a snapshot. */
      expect(screen.getByRole('article')).toHaveTextContent('کفش تازه')
   })

   it('marks the preview as a draft until the product is published', () => {
      renderCreate()

      const preview = screen.getByRole('article')

      expect(screen.getByText('پیش‌نویس')).toBeInTheDocument()
      expect(preview).toHaveTextContent('بدون عنوان')
      expect(preview).toHaveTextContent('بدون تصویر')
      /* No discount on an empty form → a single price line, no strike. */
      expect(preview).toHaveTextContent('۰ تومان')
   })

   it('counts readiness, strikes the done rows and jumps from a pending one', async () => {
      renderCreate()

      const heading = screen.getByRole('heading', { name: 'آمادگی انتشار' })
      const checklist = heading.closest('section')

      if (!checklist) throw new Error('expected the readiness section')

      expect(checklist).toHaveTextContent('۰ از ۵')

      /* Rows are buttons so a phone can tap them; the done state is spoken. */
      const title = screen.getByRole('button', { name: /عنوان محصول/ })

      expect(title).toHaveTextContent('باقی مانده')

      await user().type(screen.getByPlaceholderText('عنوان محصول'), 'Runner')

      expect(checklist).toHaveTextContent('۱ از ۵')
      expect(screen.getByRole('button', { name: /عنوان محصول/ })).toHaveTextContent(
         'انجام شد'
      )

      /* A pending row is a shortcut to the step that fixes it. */
      await user().click(screen.getByRole('button', { name: /دست‌کم یک تصویر/ }))
      expect(screen.getByText('تصاویر محصول')).toBeInTheDocument()
   })

   it('says everything is ready once every row is done', () => {
      renderEdit()

      const heading = screen.getByRole('heading', { name: 'آمادگی انتشار' })
      const checklist = heading.closest('section')

      expect(checklist).toHaveTextContent('همه‌چیز آماده است')
   })
})

describe('ProductForm header actions', () => {
   it('deletes the product from the ⋯ menu after a confirm', async () => {
      const fetch = fetchMock([() => Promise.resolve(Response.json({}))])

      renderEdit()

      await user().click(screen.getByRole('button', { name: 'عملیات بیشتر' }))
      await user().click(screen.getByRole('menuitem', { name: /حذف محصول/ }))

      /* The dialog names the product so the admin knows what will go. */
      expect(
         screen.getByRole('heading', { name: 'حذف محصول' })
      ).toBeInTheDocument()
      expect(screen.getByText(/«Runner» برای همیشه حذف می‌شود/)).toBeInTheDocument()

      await user().click(
         screen.getByRole('button', { name: 'حذف محصول', hidden: true })
      )

      await waitFor(() => {
         expect(fetch).toHaveBeenCalled()
      })
      expect(fetch.mock.calls[0][0]).toEqual('/api/admin/products/p1')
      expect(fetch.mock.calls[0][1]?.method).toEqual('DELETE')
      expect(routerMock.push).toHaveBeenCalledWith('/admin/products')
   })

   it('toasts «بایگانی» when the API archived instead of deleting', async () => {
      const { toast } = await import('react-hot-toast')

      fetchMock([() => Promise.resolve(Response.json({ archived: true }))])

      renderEdit()
      await user().click(screen.getByRole('button', { name: 'عملیات بیشتر' }))
      await user().click(screen.getByRole('menuitem', { name: /حذف محصول/ }))
      await user().click(
         screen.getByRole('button', { name: 'حذف محصول', hidden: true })
      )

      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith(
            'محصول برای حفظ سوابق سفارش‌ها بایگانی شد.'
         )
      })
   })

   it('toasts the plain delete message when nothing was archived', async () => {
      const { toast } = await import('react-hot-toast')

      fetchMock([() => Promise.resolve(Response.json({ archived: false }))])

      renderEdit()
      await user().click(screen.getByRole('button', { name: 'عملیات بیشتر' }))
      await user().click(screen.getByRole('menuitem', { name: /حذف محصول/ }))
      await user().click(
         screen.getByRole('button', { name: 'حذف محصول', hidden: true })
      )

      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith('محصول حذف شد.')
      })
   })

   it('closes the menu on Escape without opening the dialog', async () => {
      renderEdit()

      await user().click(screen.getByRole('button', { name: 'عملیات بیشتر' }))
      expect(screen.getByRole('menu')).toBeInTheDocument()

      /* Dispatch on `document` so this exercises the keydown listener, not the
         outside-click one that a click on `body` would fire. */
      fireEvent.keyDown(document, { key: 'Escape' })

      await waitFor(() => {
         expect(screen.queryByRole('menu')).not.toBeInTheDocument()
      })
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
   })

   it('leaves the menu open on an unrelated key', async () => {
      renderEdit()

      await user().click(screen.getByRole('button', { name: 'عملیات بیشتر' }))
      fireEvent.keyDown(document, { key: 'ArrowDown' })

      expect(screen.getByRole('menu')).toBeInTheDocument()
   })

   it('offers no delete menu on the create form', () => {
      renderCreate()

      expect(
         screen.queryByRole('button', { name: 'عملیات بیشتر' })
      ).not.toBeInTheDocument()
   })
})

describe('ProductForm keyboard and menu edges', () => {
   it('substitutes a default when a watched field is undefined', () => {
      /* A half-set draft (no images, no price, no categories) must still render
         the preview and the checklist instead of crashing on `.length`. The
         watch values are `undefined`, which the memo cannot paper over — this
         exercises the sidebar's own `?? ''` / `?? 0` / `?? []` fallbacks. */
      /* Deliberately malformed: the schema wants a number for `price`, and
         this fixture exists to prove the sidebar tolerates what a partial
         draft hands it at runtime. Asserted at the declaration to match the
         `existing` fixture above. */
      const partialDraft = {
         id: 'p1',
         title: undefined,
         description: null,
         keywords: null,
         images: undefined,
         price: undefined,
         discount: undefined,
         stock: 0,
         categories: [],
         brandId: 'br1',
         isAvailable: false,
      } as never

      render(
         <ProductForm
            categories={categories}
            brands={brands}
            initialData={partialDraft}
         />
      )

      /* A missing title falls back to the placeholder, not to "undefined". */
      expect(screen.getByRole('article')).toHaveTextContent('بدون عنوان')
      expect(screen.getByRole('article')).toHaveTextContent('بدون تصویر')
      expect(screen.getByRole('article')).toHaveTextContent('۰ تومان')
      expect(
         screen.getByRole('button', { name: /دسته‌بندیباقی مانده/ })
      ).toBeInTheDocument()
   })

   it('closes the ⋯ menu when the pointer goes down outside it', async () => {
      renderEdit()

      await user().click(screen.getByRole('button', { name: 'عملیات بیشتر' }))
      expect(screen.getByRole('menu')).toBeInTheDocument()

      fireEvent.mouseDown(document.body)

      await waitFor(() => {
         expect(screen.queryByRole('menu')).not.toBeInTheDocument()
      })
   })

   it('submits from the review step on Enter', async () => {
      const fetch = fetchMock([defsJson, okJson])

      const { container } = renderEdit()
      await goToReview()

      const form = container.querySelector('form')

      if (!form) throw new Error('expected the form to be rendered')
      fireEvent.submit(form)

      await waitFor(() => {
         expect(fetch).toHaveBeenCalledTimes(2)
      })
      expect(saveCall(fetch)[0]).toEqual('/api/admin/products/p1')
   })

   it('refreshes the route after a brand is quick-created', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(Response.json({ id: 'br2', title: 'Nova' }))
         )
      )
      routerMock.refresh.mockClear()

      renderCreate()
      await user().click(screen.getByRole('button', { name: /برند جدید/ }))
      /* The brand dialog names its one field «نام برند» — «عنوان» is the
         category dialog's word, and sharing it made the two indistinguishable
         to anyone who opened both. */
      await user().type(await screen.findByLabelText('نام برند'), 'Nova')
      await user().click(
         screen.getByRole('button', { name: 'ساخت و انتخاب برند' })
      )

      await waitFor(() => {
         expect(routerMock.refresh).toHaveBeenCalled()
      })
   })
})

import { StepSpecs } from '@/app/admin/(dashboard)/products/[productId]/components/steps/step-specs'
import { StepVariants } from '@/app/admin/(dashboard)/products/[productId]/components/steps/step-variants'
import type { ProductFormValues } from '@/app/admin/(dashboard)/products/[productId]/components/wizard-schema'
import { Form } from '@/components/admin/ui/form'
import {
   act,
   fireEvent,
   render,
   screen,
   waitFor,
   within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type UseFormReturn, useForm } from 'react-hook-form'

vi.mock('react-hot-toast', () => ({
   toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

const user = () => userEvent.setup({ pointerEventsCheck: 0 })

function Harness({
   defaults,
   probes = [],
   disabled = false,
   step = 'specs',
}: Readonly<{
   defaults?: Partial<ProductFormValues>
   probes?: (keyof ProductFormValues)[]
   disabled?: boolean
   /** Which step to mount; the axes moved to «تنوع‌ها» in T5. */
   step?: 'specs' | 'variants'
}>) {
   const form = useForm<ProductFormValues>({
      defaultValues: {
         title: '',
         description: '',
         keywords: '',
         images: [],
         price: 0,
         discount: 0,
         stock: 0,
         categoryIds: [],
         brandId: '',
         isFeatured: false,
         isFastDelivery: false,
         isPhysical: true,
         ...defaults,
      } as ProductFormValues,
   })

   return (
      <Form {...form}>
         {step === 'variants' ? (
            <StepVariants form={form} disabled={disabled} />
         ) : (
            <StepSpecs form={form} disabled={disabled} />
         )}
         {probes.map((name) => (
            <Probe key={name} form={form} name={name} />
         ))}
      </Form>
   )
}

const Probe = ({
   form,
   name,
}: Readonly<{
   form: UseFormReturn<ProductFormValues>
   name: keyof ProductFormValues
}>) => <output data-testid={name}>{JSON.stringify(form.watch(name))}</output>

const probeOf = (testId: string): Record<string, unknown>[] =>
   JSON.parse(screen.getByTestId(testId).textContent ?? 'null')

const definition = (overrides: Record<string, unknown> = {}) => ({
   id: 'def1',
   name: 'وزن',
   type: 'TEXT',
   unit: null,
   isFilterable: false,
   isRequired: false,
   isActive: true,
   showOnProductPage: true,
   options: [],
   categories: [{ categoryId: 'c1', isRequired: false }],
   ...overrides,
})

const option = (
   id: string,
   label: string,
   colorCode: string | null = null
) => ({ id, label, value: label, colorCode, sortOrder: 0 })

const stubAttributes = (
   definitions: unknown[],
   options: { ok?: boolean } = {}
) => {
   const fetch = vi.fn(() =>
      Promise.resolve(
         options.ok === false
            ? new Response('{}', { status: 500 })
            : Response.json(definitions)
      )
   )
   vi.stubGlobal('fetch', fetch)
   return fetch
}

const allTypes = () =>
   stubAttributes([
      definition({ id: 'd-text', name: 'متن', type: 'TEXT' }),
      definition({
         id: 'd-num',
         name: 'وزن',
         type: 'NUMBER',
         unit: 'گرم',
      }),
      definition({ id: 'd-bool', name: 'گارانتی', type: 'BOOLEAN' }),
      definition({ id: 'd-date', name: 'تاریخ', type: 'DATE' }),
      definition({
         id: 'd-single',
         name: 'رنگ',
         type: 'SINGLE_SELECT',
         options: [option('o1', 'مشکی'), option('o2', 'سفید')],
      }),
      definition({
         id: 'd-color',
         name: 'رنگ‌بندی',
         type: 'COLOR',
         options: [option('o3', 'قرمز', '#ff0000')],
      }),
      definition({
         id: 'd-multi',
         name: 'ویژگی',
         type: 'MULTI_SELECT',
         options: [option('o4', 'بلوتوث'), option('o5', 'FM')],
      }),
   ])

afterEach(() => {
   vi.unstubAllGlobals()
})

describe('StepSpecs — attribute loading', () => {
   it('asks for a category before anything else', () => {
      const fetch = stubAttributes([])

      render(<Harness />)

      expect(screen.getByText(/برای مشاهدهٔ مشخصات، ابتدا/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /مشخصهٔ جدید/ })).toBeDisabled()
      expect(fetch).not.toHaveBeenCalled()
   })

   it('shows the loading state, then the definitions', async () => {
      const fetch = stubAttributes([definition({ name: 'جنس بدنه' })])

      render(<Harness defaults={{ categoryIds: ['c1'] }} />)

      expect(screen.getByText('در حال بارگذاری مشخصات…')).toBeInTheDocument()
      expect(await screen.findByText('جنس بدنه')).toBeInTheDocument()
      expect(fetch).toHaveBeenCalledWith(
         '/api/admin/attributes?categoryIds=c1',
         { cache: 'no-store' }
      )
   })

   it('shows the empty state when the categories have no definitions', async () => {
      stubAttributes([])

      render(<Harness defaults={{ categoryIds: ['c1'] }} />)

      expect(
         await screen.findByText(/مشخصی تعریف نشده است/)
      ).toBeInTheDocument()
   })

   it('recovers from a failed load through the retry button', async () => {
      const fetch = vi
         .fn()
         .mockResolvedValueOnce(new Response('{}', { status: 500 }))
         .mockResolvedValueOnce(Response.json([definition()]))
      vi.stubGlobal('fetch', fetch)

      render(<Harness defaults={{ categoryIds: ['c1'] }} />)

      expect(
         await screen.findByText('بارگذاری مشخصات ناموفق بود.')
      ).toBeInTheDocument()

      await user().click(screen.getByRole('button', { name: 'تلاش دوباره' }))

      expect(await screen.findByText('وزن')).toBeInTheDocument()
      expect(fetch).toHaveBeenCalledTimes(2)
   })

   it('discards in-flight results when the step unmounts', async () => {
      let resolveFetch: ((response: Response) => void) | undefined
      let rejectFetch: ((error: Error) => void) | undefined
      let pending: Promise<Response> | undefined
      let call = 0
      vi.stubGlobal(
         'fetch',
         vi.fn(() => {
            call += 1
            if (call > 2) return Promise.resolve(Response.json([definition()]))
            pending = new Promise<Response>((resolve, reject) => {
               if (call === 1) resolveFetch = resolve
               else rejectFetch = reject
            })
            return pending
         })
      )

      /* Resolve AFTER the unmount — the success arm must discard it. */
      const first = render(<Harness defaults={{ categoryIds: ['c1'] }} />)
      expect(screen.getByText('در حال بارگذاری مشخصات…')).toBeInTheDocument()
      first.unmount()
      await act(async () => {
         resolveFetch?.(Response.json([definition()]))
         await pending
      })

      /* Reject AFTER the unmount — the failure arm discards it too. */
      const second = render(<Harness defaults={{ categoryIds: ['c1'] }} />)
      expect(screen.getByText('در حال بارگذاری مشخصات…')).toBeInTheDocument()
      second.unmount()
      await act(async () => {
         rejectFetch?.(new Error('offline'))
         /* The component's own .catch swallows the rejection. */
         await Promise.resolve()
      })

      /* A fresh mount still loads normally. */
      render(<Harness defaults={{ categoryIds: ['c1'] }} />)
      expect(await screen.findByText('وزن')).toBeInTheDocument()
      expect(call).toBe(3)
   })

   it('joins several categories into one query', async () => {
      const fetch = stubAttributes([])

      render(<Harness defaults={{ categoryIds: ['c1', 'c2'] }} />)

      await screen.findByText(/مشخصی تعریف نشده است/)
      expect(fetch).toHaveBeenCalledWith(
         '/api/admin/attributes?categoryIds=c1%2Cc2',
         { cache: 'no-store' }
      )
   })
})

describe('StepSpecs — attribute value editing', () => {
   const renderAll = (defaults: Partial<ProductFormValues> = {}) =>
      render(
         <Harness
            defaults={{ categoryIds: ['c1'], ...defaults }}
            probes={['attributes']}
         />
      )

   it('writes a text draft', async () => {
      allTypes()
      renderAll()
      await screen.findByText('متن')

      await user().type(screen.getByLabelText('متن'), 'ABS')
      expect(probeOf('attributes')).toEqual([
         { definitionId: 'd-text', text: 'ABS' },
      ])

      /* A second draft exists; patching it maps the first one through. */
      await user().type(screen.getByLabelText('وزن'), '120')
      expect(probeOf('attributes')).toHaveLength(2)

      /* Patching the first draft again replaces it in place. */
      await user().type(screen.getByLabelText('متن'), '!')
      expect(probeOf('attributes')[0]).toEqual({
         definitionId: 'd-text',
         text: 'ABS!',
      })
   })

   it('writes a number draft and shows the unit', async () => {
      allTypes()
      renderAll()
      await screen.findByText('وزن')
      expect(screen.getByText('گرم')).toBeInTheDocument()

      await user().type(screen.getByLabelText('وزن'), '120')

      expect(probeOf('attributes')).toEqual([
         { definitionId: 'd-num', number: 120 },
      ])
   })

   it('toggles a boolean draft both ways', async () => {
      allTypes()
      renderAll()
      await screen.findByText('گارانتی')

      await user().click(screen.getByRole('button', { name: 'بله' }))
      expect(probeOf('attributes')).toEqual([
         { definitionId: 'd-bool', boolean: true },
      ])

      await user().click(screen.getByRole('button', { name: 'خیر' }))
      expect(probeOf('attributes')).toEqual([
         { definitionId: 'd-bool', boolean: false },
      ])
   })

   it('writes a date draft given as a Hijri-Shamsi day', async () => {
      allTypes()
      renderAll()
      await screen.findByText('تاریخ')

      /* 12 Dey 1404 is 2 January 2026. The form stores ISO; only the picker
         speaks Jalali. */
      fireEvent.change(screen.getByLabelText('سال'), { target: { value: '1404' } })
      fireEvent.change(screen.getByLabelText('ماه'), { target: { value: '10' } })
      fireEvent.change(screen.getByLabelText('روز'), { target: { value: '12' } })

      expect(probeOf('attributes')).toEqual([
         { definitionId: 'd-date', date: '2026-01-02' },
      ])
   })

   it('shows a stored ISO date as a Hijri-Shamsi one', async () => {
      allTypes()
      renderAll({
         attributes: [{ definitionId: 'd-date', date: '2026-01-02' }],
      })
      await screen.findByText('تاریخ')

      expect(screen.getByText(/۱۲ دی ۱۴۰۴/)).toBeInTheDocument()
      expect(screen.getByLabelText('سال')).toHaveValue('1404')
   })

   it('refuses a day the month does not have', async () => {
      allTypes()
      renderAll()
      await screen.findByText('تاریخ')

      fireEvent.change(screen.getByLabelText('سال'), { target: { value: '1404' } })
      fireEvent.change(screen.getByLabelText('ماه'), { target: { value: '10' } })
      /* Dey has 30 days, so 31 must not commit. */
      expect(screen.getByLabelText('روز')).toBeInTheDocument()

      const day = screen.getByLabelText('روز')
      expect(
         [...(day as HTMLSelectElement).options].map((o) => o.value)
      ).not.toContain('31')
   })

   it('replaces the single select choice', async () => {
      allTypes()
      renderAll()
      await screen.findByText('رنگ')

      await user().click(screen.getByRole('button', { name: 'مشکی' }))
      expect(probeOf('attributes')).toEqual([
         { definitionId: 'd-single', optionIds: ['o1'] },
      ])

      await user().click(screen.getByRole('button', { name: 'سفید' }))
      expect(probeOf('attributes')).toEqual([
         { definitionId: 'd-single', optionIds: ['o2'] },
      ])
   })

describe('StepSpecs — values from a previous category', () => {
   it('names a value whose attribute is no longer in scope', async () => {
      /* The admin moved the product to a category where «حافظه» does not
         apply. The value is still in the form, invisible, and the next save
         would write it — so the step has to say so. */
      allTypes()
      renderAll({
         categoryIds: ['c1'],
         /* `d-date` is in `allTypes`, `d-gone` is not. */
         attributes: [
            { definitionId: 'd-gone', text: '8GB' },
            { definitionId: 'd-text', text: 'ABS' },
         ],
      })

      expect(
         await screen.findByText(/۱ مقدار مربوط به دستهٔ قبلی/)
      ).toBeInTheDocument()
      expect(
         screen.getByRole('checkbox', { name: 'این مقدارها را نگه دار' })
      ).toBeChecked()
   })

   it('stays quiet when every value still applies', async () => {
      allTypes()
      renderAll({ attributes: [{ definitionId: 'd-text', text: 'ABS' }] })

      await screen.findByText('متن')

      expect(
         screen.queryByText(/مقدار مربوط به دستهٔ قبلی/)
      ).not.toBeInTheDocument()
   })

   it('drops the orphans when the admin unticks «keep»', async () => {
      const user = userEvent.setup()
      allTypes()
      renderAll({
         attributes: [
            { definitionId: 'd-gone', text: '8GB' },
            { definitionId: 'd-text', text: 'ABS' },
         ],
      })

      const keep = await screen.findByRole('checkbox', {
         name: 'این مقدارها را نگه دار',
      })
      await user.click(keep)

      /* Only the in-scope draft is left to be submitted. */
      expect(probeOf('attributes')).toEqual([
         { definitionId: 'd-text', text: 'ABS' },
      ])
   })
})

   it('clears the single select when its chip is pressed again', async () => {
      allTypes()
      renderAll()
      await screen.findByText('رنگ')

      await user().click(screen.getByRole('button', { name: 'مشکی' }))
      expect(probeOf('attributes')).toEqual([
         { definitionId: 'd-single', optionIds: ['o1'] },
      ])

      /* Second press: the value goes away. It used to stay set forever, so a
         colour that did not apply still counted as answered. */
      await user().click(screen.getByRole('button', { name: 'مشکی' }))
      expect(probeOf('attributes')).toEqual([])
   })

   it('clears a boolean answer on a second press', async () => {
      allTypes()
      renderAll()
      await screen.findByText('گارانتی')

      await user().click(screen.getByRole('button', { name: 'بله' }))
      expect(probeOf('attributes')).toEqual([
         { definitionId: 'd-bool', boolean: true },
      ])

      await user().click(screen.getByRole('button', { name: 'بله' }))
      expect(probeOf('attributes')).toEqual([])
   })

   it('selects a color chip with its swatch', async () => {
      allTypes()
      renderAll()
      await screen.findByText('رنگ‌بندی')

      const chip = screen.getByRole('button', { name: 'قرمز' })
      expect(chip.querySelector('span[style*="--swatch"]')).not.toBeNull()

      await user().click(chip)
      expect(probeOf('attributes')).toEqual([
         { definitionId: 'd-color', optionIds: ['o3'] },
      ])
   })

   it('toggles multi select chips on and off', async () => {
      allTypes()
      renderAll()
      await screen.findByText('ویژگی')

      await user().click(screen.getByRole('button', { name: 'بلوتوث' }))
      await user().click(screen.getByRole('button', { name: 'FM' }))
      expect(probeOf('attributes')).toEqual([
         { definitionId: 'd-multi', optionIds: ['o4', 'o5'] },
      ])

      await user().click(screen.getByRole('button', { name: 'بلوتوث' }))
      expect(probeOf('attributes')).toEqual([
         { definitionId: 'd-multi', optionIds: ['o5'] },
      ])
   })

   it('drops the draft when the last value is cleared', async () => {
      allTypes()
      renderAll()
      await screen.findByText('متن')

      const input = screen.getByLabelText('متن')
      await user().type(input, 'ABS')
      await user().clear(input)

      expect(probeOf('attributes')).toEqual([])
   })

   it('keeps zero and false as real values', async () => {
      stubAttributes([
         definition({ id: 'd-num', name: 'وزن', type: 'NUMBER' }),
         definition({ id: 'd-bool', name: 'گارانتی', type: 'BOOLEAN' }),
      ])
      render(
         <Harness defaults={{ categoryIds: ['c1'] }} probes={['attributes']} />
      )
      await screen.findByText('وزن')

      await user().type(screen.getByLabelText('وزن'), '0')
      await user().click(screen.getByRole('button', { name: 'خیر' }))

      expect(probeOf('attributes')).toEqual([
         { definitionId: 'd-num', number: 0 },
         { definitionId: 'd-bool', boolean: false },
      ])
   })
})

describe('StepSpecs — required gate', () => {
   it('flags a required definition until it is filled', async () => {
      stubAttributes([definition({ isRequired: true })])

      render(
         <Harness defaults={{ categoryIds: ['c1'] }} probes={['attributes']} />
      )

      expect(await screen.findByText('اجباری')).toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent(
         'مشخصات اجباری ناقص: وزن'
      )

      await user().type(screen.getByLabelText('وزن'), '120')

      await waitFor(() => {
         expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      })
   })

   it('treats a required category link as required', async () => {
      stubAttributes([
         definition({
            isRequired: false,
            categories: [
               { categoryId: 'c1', isRequired: true },
               { categoryId: 'c2', isRequired: false },
            ],
         }),
      ])

      render(<Harness defaults={{ categoryIds: ['c1'] }} />)

      expect(await screen.findByText('اجباری')).toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent(
         'مشخصات اجباری ناقص: وزن'
      )
   })

   it('names the category an attribute was inherited from', async () => {
      /* Linked to «موبایل» only, while the product sits in «لپ‌تاپ»: the row
         came in through the category tree, and the badge says so. */
      stubAttributes([
         definition({
            name: 'گارانتی',
            categories: [{ categoryId: 'c-mobile', isRequired: false }],
            categoryLabels: [{ categoryId: 'c-mobile', title: 'موبایل' }],
         }),
      ])

      render(<Harness defaults={{ categoryIds: ['c-laptop'] }} />)

      expect(await screen.findByText('از دستهٔ موبایل')).toBeInTheDocument()
   })

   it('shows no badge for an attribute linked to no category at all', async () => {
      /* It reached the step through some path that left `categories` empty;
         there is no category to name, so the row is plain. */
      stubAttributes([
         definition({ name: 'جنس', categories: [], categoryLabels: [] }),
      ])

      render(<Harness defaults={{ categoryIds: ['c1'] }} />)

      expect(await screen.findByText('جنس')).toBeInTheDocument()
      expect(screen.queryByText(/از دستهٔ/)).not.toBeInTheDocument()
   })

   it('shows no badge when the server sent no labels', async () => {
      stubAttributes([
         definition({
            name: 'گارانتی',
            categories: [{ categoryId: 'c-other', isRequired: false }],
            categoryLabels: undefined,
         }),
      ])

      render(<Harness defaults={{ categoryIds: ['c1'] }} />)

      expect(await screen.findByText('گارانتی')).toBeInTheDocument()
      expect(screen.queryByText(/از دستهٔ/)).not.toBeInTheDocument()
   })

   it('names the first label outside the product’s categories', async () => {
      /* Two inherited categories, neither of them the product's own: the
         badge names the first, and never an own category even when it is
         present in the label list. */
      stubAttributes([
         definition({
            name: 'گارانتی',
            categories: [
               { categoryId: 'c-mobile', isRequired: false },
               { categoryId: 'c-tablet', isRequired: false },
            ],
            categoryLabels: [
               { categoryId: 'c-laptop', title: 'لپ‌تاپ' },
               { categoryId: 'c-mobile', title: 'موبایل' },
               { categoryId: 'c-tablet', title: 'تبلت' },
            ],
         }),
      ])

      render(<Harness defaults={{ categoryIds: ['c-laptop'] }} />)

      expect(await screen.findByText('از دستهٔ موبایل')).toBeInTheDocument()
      expect(screen.queryByText('از دستهٔ لپ‌تاپ')).not.toBeInTheDocument()
   })

   it('shows no inheritance badge for a global or a direct link', async () => {
      /* A global belongs to no one category, and a direct link needs no
         explanation — a badge on either would be noise. */
      stubAttributes([
         definition({ id: 'd-global', name: 'برند', isGlobal: true }),
         definition({ id: 'd-direct', name: 'جنس' }),
      ])

      render(<Harness defaults={{ categoryIds: ['c1'] }} />)

      expect(await screen.findByText('برند')).toBeInTheDocument()
      expect(screen.queryByText(/از دستهٔ/)).not.toBeInTheDocument()
   })

   it('stays quiet for an optional definition', async () => {
      stubAttributes([definition()])

      render(<Harness defaults={{ categoryIds: ['c1'] }} />)

      await screen.findByText('وزن')
      expect(screen.queryByText('اجباری')).not.toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
   })
})

describe('StepSpecs — quick-create attribute dialog', () => {
   it('creates a NUMBER attribute with a unit and reloads the list', async () => {
      const { toast } = await import('react-hot-toast')
      const fetch = vi
         .fn()
         .mockResolvedValueOnce(Response.json([]))
         .mockResolvedValueOnce(Response.json({ id: 'd-new' }, { status: 201 }))
         .mockResolvedValueOnce(
            Response.json([
               definition({ id: 'd-new', name: 'وزن', type: 'NUMBER' }),
            ])
         )
      vi.stubGlobal('fetch', fetch)

      render(<Harness defaults={{ categoryIds: ['c1'] }} />)
      await screen.findByText(/مشخصی تعریف نشده است/)

      await user().click(screen.getByRole('button', { name: /مشخصهٔ جدید/ }))
      await user().type(screen.getByLabelText('نام مشخصه'), 'وزن')
      await user().click(screen.getByRole('combobox'))
      await user().click(await screen.findByRole('option', { name: 'عددی' }))
      expect(screen.getByLabelText('واحد')).toBeInTheDocument()
      await user().type(screen.getByLabelText('واحد'), 'گرم')
      await user().click(screen.getByRole('checkbox', { name: 'قابل فیلتر' }))
      await user().click(screen.getByRole('checkbox', { name: 'اجباری' }))
      await user().click(screen.getByRole('button', { name: 'ایجاد' }))

      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith('مشخصه ایجاد شد.')
      })
      const postCall = fetch.mock.calls.find(
         ([, init]) => (init as RequestInit | undefined)?.method === 'POST'
      )
      expect(JSON.parse(String(postCall?.[1]?.body))).toMatchObject({
         name: 'وزن',
         type: 'NUMBER',
         unit: 'گرم',
         isFilterable: true,
         isRequired: true,
         categoryIds: ['c1'],
      })
      expect(await screen.findByLabelText('وزن')).toBeInTheDocument()
   })

   it('sends options for an option-based type', async () => {
      const { toast } = await import('react-hot-toast')
      const fetch = vi
         .fn()
         .mockResolvedValueOnce(Response.json([]))
         .mockResolvedValueOnce(Response.json({ id: 'd-new' }, { status: 201 }))
         .mockResolvedValueOnce(Response.json([]))
      vi.stubGlobal('fetch', fetch)

      render(<Harness defaults={{ categoryIds: ['c1'] }} />)
      await screen.findByText(/مشخصی تعریف نشده است/)

      await user().click(screen.getByRole('button', { name: /مشخصهٔ جدید/ }))
      await user().type(screen.getByLabelText('نام مشخصه'), 'رنگ')
      await user().click(screen.getByRole('combobox'))
      await user().click(
         await screen.findByRole('option', { name: 'انتخاب تکی' })
      )
      expect(screen.getByLabelText('برچسب گزینه')).toBeInTheDocument()
      await user().type(screen.getByLabelText('برچسب گزینه'), 'مشکی')
      await user().click(screen.getByRole('button', { name: 'افزودن گزینه' }))
      expect(screen.getAllByLabelText('برچسب گزینه')).toHaveLength(2)
      /* Typing into the second input leaves the first one untouched. */
      await user().type(screen.getAllByLabelText('برچسب گزینه')[1], 'سفید')
      await user().click(
         screen.getAllByRole('button', { name: 'حذف گزینه' })[1]
      )
      expect(screen.getAllByLabelText('برچسب گزینه')).toHaveLength(1)
      await user().click(screen.getByRole('button', { name: 'ایجاد' }))

      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith('مشخصه ایجاد شد.')
      })
      const postCall = fetch.mock.calls.find(
         ([, init]) => (init as RequestInit | undefined)?.method === 'POST'
      )
      const body = JSON.parse(String(postCall?.[1]?.body))
      expect(body.options).toEqual([{ label: 'مشکی', value: 'مشکی' }])
      expect(body.unit).toBeUndefined()
   })

   it('carries a colour on every option of a COLOR attribute', async () => {
      const { toast } = await import('react-hot-toast')
      const fetch = vi
         .fn()
         .mockResolvedValueOnce(Response.json([]))
         .mockResolvedValueOnce(Response.json({ id: 'd-new' }, { status: 201 }))
         .mockResolvedValueOnce(
            Response.json([
               definition({ id: 'd-new', name: 'رنگ بدنه', type: 'COLOR' }),
            ])
         )
      vi.stubGlobal('fetch', fetch)

      render(<Harness defaults={{ categoryIds: ['c1'] }} />)
      await screen.findByText(/مشخصی تعریف نشده است/)

      await user().click(screen.getByRole('button', { name: /مشخصهٔ جدید/ }))
      await user().type(screen.getByLabelText('نام مشخصه'), 'رنگ بدنه')
      await user().click(screen.getByRole('combobox'))
      await user().click(await screen.findByRole('option', { name: 'رنگ' }))

      /* Picking a swatch fills both the colour and — on an empty row — the
         label. This is the assertion that would have caught the stale-closure
         bug where the label write clobbered the colour write. */
      await user().click(screen.getByRole('button', { name: 'قرمز' }))
      expect(screen.getByLabelText('برچسب گزینه')).toHaveValue('قرمز')
      expect(screen.getByRole('button', { name: 'قرمز' })).toHaveAttribute(
         'aria-pressed',
         'true'
      )

      await user().click(screen.getByRole('button', { name: 'ایجاد' }))

      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith('مشخصه ایجاد شد.')
      })
      const postCall = fetch.mock.calls.find(
         ([, init]) => (init as RequestInit | undefined)?.method === 'POST'
      )
      expect(JSON.parse(String(postCall?.[1]?.body)).options).toEqual([
         { label: 'قرمز', value: 'قرمز', colorCode: '#DC2626' },
      ])
   })

   it('keeps each colour row independent across two options', async () => {
      const fetch = vi
         .fn()
         .mockResolvedValueOnce(Response.json([]))
         .mockResolvedValueOnce(Response.json({ id: 'd-new' }, { status: 201 }))
         .mockResolvedValueOnce(Response.json([]))
      vi.stubGlobal('fetch', fetch)

      render(<Harness defaults={{ categoryIds: ['c1'] }} />)
      await screen.findByText(/مشخصی تعریف نشده است/)

      await user().click(screen.getByRole('button', { name: /مشخصهٔ جدید/ }))
      await user().type(screen.getByLabelText('نام مشخصه'), 'رنگ بدنه')
      await user().click(screen.getByRole('combobox'))
      await user().click(await screen.findByRole('option', { name: 'رنگ' }))
      await user().click(screen.getByRole('button', { name: 'افزودن گزینه' }))

      /* Name the second row first, so its label is already filled when a
         colour arrives — the name must not overwrite what was typed. */
      const labels = screen.getAllByLabelText('برچسب گزینه')
      expect(labels).toHaveLength(2)
      await user().type(labels[1], 'سفارشی')

      const palettes = screen.getAllByRole('group', { name: 'انتخاب رنگ' })
      expect(palettes).toHaveLength(2)
      await user().click(
         within(palettes[1]).getByRole('button', { name: 'آبی' })
      )

      /* Only the second row changed; the first row's label and colour are
         untouched. */
      expect(screen.getAllByLabelText('برچسب گزینه')[0]).toHaveValue('')
      expect(screen.getAllByLabelText('برچسب گزینه')[1]).toHaveValue('سفارشی')
      expect(
         within(screen.getAllByRole('group', { name: 'انتخاب رنگ' })[0])
            .getByRole('button', { name: 'مشکی' })
            .getAttribute('aria-pressed')
      ).toBe('false')

      /* Removing the first row leaves the second one's colour intact, which is
         the `entryIndex === index ? … : entry` path for the non-target rows. */
      await user().click(
         screen.getAllByRole('button', { name: 'حذف گزینه' })[0]
      )
      expect(screen.getAllByLabelText('برچسب گزینه')).toHaveLength(1)
      expect(screen.getByLabelText('برچسب گزینه')).toHaveValue('سفارشی')
   })

   it('types a custom hex and drops it when cleared', async () => {
      const fetch = vi
         .fn()
         .mockResolvedValueOnce(Response.json([]))
         .mockResolvedValueOnce(Response.json({ id: 'd-new' }, { status: 201 }))
         .mockResolvedValueOnce(Response.json([]))
      vi.stubGlobal('fetch', fetch)

      render(<Harness defaults={{ categoryIds: ['c1'] }} />)
      await screen.findByText(/مشخصی تعریف نشده است/)

      await user().click(screen.getByRole('button', { name: /مشخصهٔ جدید/ }))
      await user().type(screen.getByLabelText('نام مشخصه'), 'رنگ بدنه')
      await user().click(screen.getByRole('combobox'))
      await user().click(await screen.findByRole('option', { name: 'رنگ' }))

      await user().type(screen.getByLabelText('برچسب گزینه'), 'عنابی')
      const hex = screen.getByLabelText('کد رنگ')
      /* A bare `rrggbb` is accepted, and the value is normalised to upper
         case — the API's schema is case-insensitive but the stored value
         should be stable. */
      await user().clear(hex)
      await user().type(hex, '7c3aed')
      expect(hex).toHaveValue('#7C3AED')

      await user().click(screen.getByRole('button', { name: 'ایجاد' }))
      await waitFor(() => {
         expect(
            fetch.mock.calls.some(
               ([, init]) => (init as RequestInit | undefined)?.method === 'POST'
            )
         ).toBe(true)
      })
      const postCall = fetch.mock.calls.find(
         ([, init]) => (init as RequestInit | undefined)?.method === 'POST'
      )
      expect(JSON.parse(String(postCall?.[1]?.body)).options).toEqual([
         { label: 'عنابی', value: 'عنابی', colorCode: '#7C3AED' },
      ])
   })

   it('sends no colour for a non-colour option type', async () => {
      const fetch = vi
         .fn()
         .mockResolvedValueOnce(Response.json([]))
         .mockResolvedValueOnce(Response.json({ id: 'd-new' }, { status: 201 }))
         .mockResolvedValueOnce(Response.json([]))
      vi.stubGlobal('fetch', fetch)

      render(<Harness defaults={{ categoryIds: ['c1'] }} />)
      await screen.findByText(/مشخصی تعریف نشده است/)

      await user().click(screen.getByRole('button', { name: /مشخصهٔ جدید/ }))
      await user().type(screen.getByLabelText('نام مشخصه'), 'جنس')
      await user().click(screen.getByRole('combobox'))
      await user().click(
         await screen.findByRole('option', { name: 'انتخاب تکی' })
      )
      /* No palette on a SINGLE_SELECT: the field only makes sense for COLOR. */
      expect(
         screen.queryByRole('group', { name: 'انتخاب رنگ' })
      ).not.toBeInTheDocument()

      await user().type(screen.getByLabelText('برچسب گزینه'), 'پنبه')
      await user().click(screen.getByRole('button', { name: 'ایجاد' }))
      await waitFor(() => {
         expect(
            fetch.mock.calls.some(
               ([, init]) => (init as RequestInit | undefined)?.method === 'POST'
            )
         ).toBe(true)
      })
      const postCall = fetch.mock.calls.find(
         ([, init]) => (init as RequestInit | undefined)?.method === 'POST'
      )
      expect(JSON.parse(String(postCall?.[1]?.body)).options).toEqual([
         { label: 'پنبه', value: 'پنبه' },
      ])
   })

   it('keeps the dialog open when the API rejects', async () => {
      const { toast } = await import('react-hot-toast')
      const fetch = vi
         .fn()
         .mockResolvedValueOnce(Response.json([]))
         .mockResolvedValueOnce(
            Response.json({ message: 'ATTRIBUTE_KEY_EXISTS' }, { status: 409 })
         )
      vi.stubGlobal('fetch', fetch)

      render(<Harness defaults={{ categoryIds: ['c1'] }} />)
      await screen.findByText(/مشخصی تعریف نشده است/)

      await user().click(screen.getByRole('button', { name: /مشخصهٔ جدید/ }))
      await user().type(screen.getByLabelText('نام مشخصه'), 'وزن')
      await user().click(screen.getByRole('button', { name: 'ایجاد' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'خطایی رخ داد. دوباره تلاش کنید.'
         )
      })
      expect(screen.getByLabelText('نام مشخصه')).toHaveValue('وزن')
   })

   it('toasts on a network failure and resets the pending state', async () => {
      const { toast } = await import('react-hot-toast')
      const fetch = vi
         .fn()
         .mockResolvedValueOnce(Response.json([]))
         .mockRejectedValueOnce(new Error('offline'))
      vi.stubGlobal('fetch', fetch)

      render(<Harness defaults={{ categoryIds: ['c1'] }} />)
      await screen.findByText(/مشخصی تعریف نشده است/)

      await user().click(screen.getByRole('button', { name: /مشخصهٔ جدید/ }))
      await user().type(screen.getByLabelText('نام مشخصه'), 'وزن')
      await user().click(screen.getByRole('button', { name: 'ایجاد' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalled()
      })
      /* The dialog is still open and the create button works again. */
      expect(screen.getByRole('button', { name: 'ایجاد' })).toBeEnabled()
   })

   it('disables create for a short or blank name', async () => {
      stubAttributes([])

      render(<Harness defaults={{ categoryIds: ['c1'] }} />)
      await screen.findByText(/مشخصی تعریف نشده است/)

      await user().click(screen.getByRole('button', { name: /مشخصهٔ جدید/ }))
      const create = screen.getByRole('button', { name: 'ایجاد' })
      expect(create).toBeDisabled()

      await user().type(screen.getByLabelText('نام مشخصه'), 'و')
      expect(create).toBeDisabled()

      await user().type(screen.getByLabelText('نام مشخصه'), 'ژ')
      expect(create).toBeEnabled()
   })

   it('cancels and resets the dialog', async () => {
      stubAttributes([])

      render(<Harness defaults={{ categoryIds: ['c1'] }} />)
      await screen.findByText(/مشخصی تعریف نشده است/)

      await user().click(screen.getByRole('button', { name: /مشخصهٔ جدید/ }))
      await user().type(screen.getByLabelText('نام مشخصه'), 'وزن')
      await user().click(screen.getByRole('button', { name: 'انصراف' }))

      await user().click(screen.getByRole('button', { name: /مشخصهٔ جدید/ }))
      expect(screen.getByLabelText('نام مشخصه')).toHaveValue('')
   })
})

describe('StepSpecs — variant axes and matrix', () => {
   const renderMatrix = (
      defaults: Partial<ProductFormValues> = {},
      disabled = false
   ) =>
      render(
         <Harness
            defaults={{ categoryIds: ['c1'], ...defaults }}
            probes={['options', 'variants']}
            disabled={disabled}
            step="variants"
         />
      )

   it('starts with the empty-axis state', async () => {
      stubAttributes([])
      renderMatrix()

      expect(
         await screen.findByText('هنوز محوری ساخته نشده است.')
      ).toBeInTheDocument()
   })

   it('builds the matrix, edits rows and keeps overrides on rename', async () => {
      stubAttributes([])
      renderMatrix()
      await screen.findByText('هنوز محوری ساخته نشده است.')

      await user().click(
         screen.getByRole('button', { name: /افزودن محور تنوع/ })
      )
      /* A fresh axis starts with one empty value → the placeholder row. */
      expect(screen.getByText('—')).toBeInTheDocument()

      await user().type(screen.getByLabelText('عنوان محور، مثل رنگ'), 'رنگ')
      await user().type(screen.getByLabelText('مقدار، مثل مشکی'), 'مشکی')
      expect(probeOf('variants')).toEqual([
         { values: ['مشکی'], stock: 0, isAvailable: true },
      ])

      await user().click(
         screen.getAllByRole('button', { name: 'افزودن مقدار' })[0]
      )
      const valueInputs = screen.getAllByLabelText('مقدار، مثل مشکی')
      await user().type(valueInputs[1], 'سفید')
      expect(probeOf('variants')).toHaveLength(2)

      /* Every row control writes through patchVariant. */
      await user().type(screen.getAllByLabelText('کد محصول')[0], 'SKU-1')
      await user().type(screen.getAllByLabelText('قیمت')[0], '15000')
      await user().type(screen.getAllByLabelText('تخفیف')[0], '1000')
      await user().type(screen.getAllByLabelText('موجودی انبار')[0], '5')
      await user().click(
         screen.getAllByRole('checkbox', { name: 'قابل خرید' })[0]
      )
      expect(probeOf('variants')[0]).toEqual({
         values: ['مشکی'],
         stock: 5,
         isAvailable: false,
         sku: 'SKU-1',
         price: 15_000,
         discount: 1000,
      })

      /* Renaming the second value keeps the first row's overrides. */
      await user().clear(valueInputs[1])
      await user().type(valueInputs[1], 'نقره‌ای')
      expect(probeOf('variants')[0].stock).toBe(5)
      expect(probeOf('variants')[1].values).toEqual(['نقره‌ای'])

      /* A cleared number input means "no value", not zero. */
      await user().clear(screen.getAllByLabelText('موجودی انبار')[0])
      expect(probeOf('variants')[0].stock).toBeUndefined()
   })

   it('edits one axis while another exists', async () => {
      stubAttributes([])
      renderMatrix()
      await screen.findByText('هنوز محوری ساخته نشده است.')

      /* First axis: رنگ / مشکی */
      await user().click(
         screen.getByRole('button', { name: /افزودن محور تنوع/ })
      )
      const titleInputs = screen.getAllByLabelText('عنوان محور، مثل رنگ')
      await user().type(titleInputs[0], 'رنگ')
      await user().type(screen.getByLabelText('مقدار، مثل مشکی'), 'مشکی')

      /* Second axis: سایز / 40 */
      await user().click(
         screen.getByRole('button', { name: /افزودن محور تنوع/ })
      )
      await user().type(
         screen.getAllByLabelText('عنوان محور، مثل رنگ')[1],
         'سایز'
      )
      await user().type(screen.getAllByLabelText('مقدار، مثل مشکی')[1], '40')
      expect(probeOf('variants')).toEqual([
         { values: ['مشکی', '40'], stock: 0, isAvailable: true },
      ])

      /* Renaming the FIRST axis leaves the second one untouched. */
      await user().clear(screen.getAllByLabelText('عنوان محور، مثل رنگ')[0])
      await user().type(
         screen.getAllByLabelText('عنوان محور، مثل رنگ')[0],
         'رنگ'
      )
      expect(screen.getAllByLabelText('عنوان محور، مثل رنگ')[1]).toHaveValue(
         'سایز'
      )

      /* Editing the SECOND axis's value leaves the first one untouched. */
      await user().type(screen.getAllByLabelText('مقدار، مثل مشکی')[1], '42')
      expect(probeOf('variants')[0].values).toEqual(['مشکی', '4042'])

      /* Adding a value to the first axis grows only its combinations. */
      await user().click(
         screen.getAllByRole('button', { name: 'افزودن مقدار' })[0]
      )
      await user().type(screen.getAllByLabelText('مقدار، مثل مشکی')[2], 'سفید')
      expect(probeOf('variants')).toHaveLength(2)

      /* Removing the single value of the SECOND axis edits that axis in
         place — the first axis is never rebuilt. */
      await user().click(
         screen.getAllByRole('button', { name: 'حذف مقدار' })[1]
      )
      expect(probeOf('variants')).toEqual([
         { values: ['مشکی', '4042سفید'], stock: 0, isAvailable: true },
      ])
      await user().click(
         screen.getAllByRole('button', { name: 'حذف مقدار' })[1]
      )
      expect(probeOf('options')).toEqual([
         { title: 'رنگ', values: [{ value: 'مشکی' }] },
         { title: 'سایز', values: [] },
      ])

      /* Removing the second axis keeps the first one. */
      const removeAxisButtons = screen.getAllByRole('button', {
         name: 'حذف محور',
      })
      await user().click(removeAxisButtons[1])
      expect(probeOf('options')).toHaveLength(1)
      expect(probeOf('variants')).toEqual([
         { values: ['مشکی'], stock: 0, isAvailable: true },
      ])
   })

   it('removes a value, an axis and shows the empty states', async () => {
      stubAttributes([])
      renderMatrix()
      await screen.findByText('هنوز محوری ساخته نشده است.')

      await user().click(
         screen.getByRole('button', { name: /افزودن محور تنوع/ })
      )
      await user().type(screen.getByLabelText('عنوان محور، مثل رنگ'), 'رنگ')
      await user().type(screen.getByLabelText('مقدار، مثل مشکی'), 'مشکی')
      await user().click(
         screen.getAllByRole('button', { name: 'افزودن مقدار' })[0]
      )
      await user().type(screen.getAllByLabelText('مقدار، مثل مشکی')[1], 'سفید')
      expect(probeOf('variants')).toHaveLength(2)

      /* Remove one value → one row left. */
      await user().click(
         screen.getAllByRole('button', { name: 'حذف مقدار' })[0]
      )
      expect(probeOf('variants')).toHaveLength(1)

      /* Remove the last value → no combinations at all. */
      await user().click(screen.getByRole('button', { name: 'حذف مقدار' }))
      expect(
         screen.getByText('برای ساخت ترکیب، به هر محور حداقل یک مقدار بدهید.')
      ).toBeInTheDocument()

      /* Remove the axis → back to the empty state. */
      await user().click(screen.getByRole('button', { name: 'حذف محور' }))
      expect(screen.getByText('هنوز محوری ساخته نشده است.')).toBeInTheDocument()
      expect(probeOf('options')).toEqual([])
      expect(probeOf('variants')).toEqual([])
   })

   it('writes a variant image and clears it back to null', async () => {
      stubAttributes([])
      renderMatrix({
         options: [{ title: 'رنگ', values: [{ value: 'مشکی' }] }],
         /* The table only exists once a combination does. */
         variants: [{ values: ['مشکی'], stock: 0, isAvailable: true }],
      })
      await screen.findByRole('button', { name: 'افزودن مقدار' })

      const input = screen.getByLabelText('تصویر این ترکیب (اختیاری)')
      await user().type(input, 'https://cdn.example/black.png')
      const written = JSON.parse(
         screen.getByTestId('variants').textContent ?? '[]'
      ) as { image?: string | null }[]
      expect(written[0].image).toBe('https://cdn.example/black.png')

      /* Clearing the field stores null — "this combination uses the product
         gallery" — rather than the empty string, which the API would have to
         guess about. */
      await user().clear(input)
      const cleared = JSON.parse(
         screen.getByTestId('variants').textContent ?? '[]'
      ) as { image?: string | null }[]
      expect(cleared[0].image).toBeNull()
   })

   it('checks the cap before building the matrix, not after', async () => {
      stubAttributes([])
      /* One axis holding 200 values is exactly at the cap; adding one more
         value makes it 201. The guard must refuse BEFORE `rebuildVariantRows`
         allocates 201 rows — on a real 3-axis product this is the difference
         between a warning and a frozen tab. */
      renderMatrix({
         options: [
            {
               title: 'رنگ',
               values: Array.from({ length: 200 }, (_, index) => ({
                  value: `v${String(index)}`,
               })),
            },
         ],
      })
      await screen.findByRole('button', { name: 'افزودن مقدار' })

      /* The probe renders `JSON.stringify(watch(...))`, which is `undefined`
         (not `null`) before the field is ever touched — an empty string. */
      const raw = screen.getByTestId('variants').textContent
      const before = raw ? (JSON.parse(raw) as unknown[]) : []
      await user().click(
         screen.getAllByRole('button', { name: 'افزودن مقدار' })[0]
      )

      /* The axes still change — that is how the admin backs out. The rows do
         not, because generating them is the expensive part. */
      const optionsProbe = screen.getByTestId('options').textContent
      const axes = optionsProbe
         ? (JSON.parse(optionsProbe) as { values: unknown[] }[])
         : []
      expect(axes[0].values).toHaveLength(201)
      const variantsProbe = screen.getByTestId('variants').textContent
      expect(variantsProbe ? JSON.parse(variantsProbe) : []).toEqual(before)
      expect(await screen.findByRole('alert')).toHaveTextContent(
         'تعداد ترکیب‌ها از حد مجاز بیشتر است'
      )
   })

   it('warns when the combinations exceed the cap', async () => {
      stubAttributes([])
      renderMatrix({
         options: [
            {
               title: 'رنگ',
               values: Array.from({ length: 201 }, (_, index) => ({
                  value: `v${String(index)}`,
               })),
            },
         ],
      })

      expect(await screen.findByRole('alert')).toHaveTextContent(
         'تعداد ترکیب‌ها از حد مجاز بیشتر است'
      )
   })

   it('disables every control on the variants step when loading', () => {
      stubAttributes([])
      renderMatrix(
         { options: [{ title: 'رنگ', values: [{ value: 'مشکی' }] }] },
         true
      )

      /* The quick-create button belongs to the specs step now, so it is
         asserted there — this one covers the controls that moved. */
      expect(screen.getByLabelText('عنوان محور، مثل رنگ')).toBeDisabled()
      expect(screen.getByLabelText('مقدار، مثل مشکی')).toBeDisabled()
      expect(
         screen.getByRole('button', { name: /افزودن محور تنوع/ })
      ).toBeDisabled()
   })
})

describe('StepSpecs — duplicate axis name', () => {
   it('warns when an axis repeats a spec attribute’s name', async () => {
      /* Two controls both labelled «رنگ» — one describing the product, one
         choosing a SKU — is a product page the shopper cannot read. The
         variant step cannot detect this: it only has definition ids. */
      stubAttributes([definition({ id: 'd-color', name: 'رنگ', type: 'TEXT' })])
      render(
         <Harness
            defaults={{
               categoryIds: ['c1'],
               options: [{ title: 'رنگ', values: [{ value: 'مشکی' }] }],
            }}
         />
      )

      expect(
         await screen.findByText(/هم ویژگی است و هم محور تنوع/)
      ).toBeInTheDocument()
   })

   it('stays quiet when the names differ', async () => {
      stubAttributes([definition({ id: 'd-color', name: 'رنگ', type: 'TEXT' })])
      render(
         <Harness
            defaults={{
               categoryIds: ['c1'],
               options: [{ title: 'جنس', values: [{ value: 'چرم' }] }],
            }}
         />
      )

      await screen.findByText('رنگ')
      expect(
         screen.queryByText(/هم ویژگی است و هم محور تنوع/)
      ).not.toBeInTheDocument()
   })
})

describe('StepSpecs — disabled state', () => {
   it('disables the quick-create control when loading', async () => {
      stubAttributes([])
      render(<Harness defaults={{ categoryIds: ['c1'] }} disabled />)

      expect(
         await screen.findByRole('button', { name: /مشخصهٔ جدید/ })
      ).toBeDisabled()
   })
})

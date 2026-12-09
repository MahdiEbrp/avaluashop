import { StepBasic } from '@/app/admin/(dashboard)/products/[productId]/components/steps/step-basic'
import { StepOrganization } from '@/app/admin/(dashboard)/products/[productId]/components/steps/step-organization'
import type {
   ProductFormValues,
} from '@/app/admin/(dashboard)/products/[productId]/components/wizard-schema'
import { Form } from '@/components/admin/ui/form'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useForm, type UseFormReturn } from 'react-hook-form'
import { present } from '../support/assert'

vi.mock('react-hot-toast', () => ({
   toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

const user = () => userEvent.setup({ pointerEventsCheck: 0 })

function Harness({
   defaults,
   probes = [],
   renderStep,
}: Readonly<{
   defaults?: Partial<ProductFormValues>
   probes?: (keyof ProductFormValues)[]
   renderStep: (form: UseFormReturn<ProductFormValues>) => React.ReactNode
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
      },
   })

   return (
      <Form {...form}>
         {renderStep(form)}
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

const probeOf = (testId: string) =>
   JSON.parse(screen.getByTestId(testId).textContent ?? 'null') as unknown

const brands = [{ id: 'br1', title: 'Acme' }] as never[]
const categories = [
   { id: 'c1', title: 'Shoes' },
   { id: 'c2', title: 'Bags' },
] as never[]

const renderBasic = (
   defaults: Partial<ProductFormValues> = {},
   onBrandCreated: () => void = vi.fn()
) =>
   render(
      <Harness
         defaults={defaults}
         probes={['brandId']}
         renderStep={(form) => (
            <StepBasic
               form={form}
               brands={brands}
               disabled={false}
               onBrandCreated={onBrandCreated}
            />
         )}
      />
   )

const renderOrg = (
   defaults: Partial<ProductFormValues> = {},
   onCategoryCreated: () => void = vi.fn()
) =>
   render(
      <Harness
         defaults={defaults}
         probes={['categoryIds']}
         renderStep={(form) => (
            <StepOrganization
               form={form}
               categories={categories}
               disabled={false}
               onCategoryCreated={onCategoryCreated}
            />
         )}
      />
   )

const openBrandDialog = async () => {
   await user().click(
      screen.getByRole('button', { name: 'برند جدید' })
   )
}

const openCategoryDialog = async () => {
   await user().click(
      screen.getByRole('button', { name: 'دسته‌بندی جدید' })
   )
}

afterEach(() => {
   vi.unstubAllGlobals()
})

describe('StepBasic — brand quick-create', () => {
   it('creates the brand, selects it and notifies the page', async () => {
      const { toast } = await import('react-hot-toast')
      const onBrandCreated = vi.fn()
      const fetch = vi.fn(
         (_url: string, _init?: RequestInit) =>
            Response.json(
               { id: 'br2', title: 'Nova', created: true },
               { status: 201 }
            )
      )
      vi.stubGlobal('fetch', fetch)

      renderBasic({}, onBrandCreated)
      await openBrandDialog()
      await user().type(screen.getByLabelText('نام برند'), 'Nova')
      await user().click(screen.getByRole('button', { name: 'ساخت و انتخاب برند' }))

      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith(
            'برند ایجاد شد و انتخاب شد.'
         )
      })
      expect(fetch).toHaveBeenCalledWith(
         '/api/admin/brands/quick-create',
         expect.objectContaining({ method: 'POST' })
      )
      expect(
         JSON.parse(present(fetch.mock.calls[0][1]).body as string)
      ).toEqual({
         title: 'Nova',
      })
      expect(probeOf('brandId')).toBe('br2')
      expect(onBrandCreated).toHaveBeenCalled()
      /* The dialog closed and reset. */
      expect(screen.queryByLabelText('نام برند')).not.toBeInTheDocument()
   })

   it('selects an existing brand without creating a duplicate', async () => {
      const { toast } = await import('react-hot-toast')
      const fetch = vi.fn(
         () =>
            Response.json({ id: 'br1', title: 'Acme', created: false })
      )
      vi.stubGlobal('fetch', fetch)

      renderBasic({ brandId: '' })
      await openBrandDialog()
      await user().type(screen.getByLabelText('نام برند'), 'acme')
      await user().click(screen.getByRole('button', { name: 'ساخت و انتخاب برند' }))

      await waitFor(() => { expect(toast.success).toHaveBeenCalled() })
      expect(probeOf('brandId')).toBe('br1')
   })

   it('keeps the dialog open when the API rejects', async () => {
      const { toast } = await import('react-hot-toast')
      const onBrandCreated = vi.fn()
      const fetch = vi.fn(
         () =>
            Response.json(
               { message: 'BRAND_CREATE_FAILED' },
               { status: 500 }
            )
      )
      vi.stubGlobal('fetch', fetch)

      renderBasic({}, onBrandCreated)
      await openBrandDialog()
      await user().type(screen.getByLabelText('نام برند'), 'Nova')
      await user().click(screen.getByRole('button', { name: 'ساخت و انتخاب برند' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'خطایی رخ داد. دوباره تلاش کنید.'
         )
      })
      expect(screen.getByLabelText('نام برند')).toHaveValue('Nova')
      expect(onBrandCreated).not.toHaveBeenCalled()
      expect(probeOf('brandId')).toBe('')
   })

   it('toasts on a network failure', async () => {
      const { toast } = await import('react-hot-toast')
      const fetch = vi.fn(() => {
         throw new Error('offline')
      })
      vi.stubGlobal('fetch', fetch)

      renderBasic()
      await openBrandDialog()
      await user().type(screen.getByLabelText('نام برند'), 'Nova')
      await user().click(screen.getByRole('button', { name: 'ساخت و انتخاب برند' }))

      await waitFor(() => { expect(toast.error).toHaveBeenCalled() })
   })

   it('submits with the Enter key', async () => {
      const fetch = vi.fn(
         () =>
            Response.json({ id: 'br2', title: 'Nova' }, { status: 201 })
      )
      vi.stubGlobal('fetch', fetch)

      renderBasic()
      await openBrandDialog()
      await user().type(screen.getByLabelText('نام برند'), 'Nova')
      await user().type(screen.getByLabelText('نام برند'), '{Enter}')

      await waitFor(() => { expect(fetch).toHaveBeenCalled() })
   })

   it('disables the input while submitting and closes on success', async () => {
      let resolveFetch: ((response: Response) => void) | undefined
      let pending: Promise<Response> | undefined
      const fetch = vi.fn(() => {
         pending = new Promise<Response>((resolve) => {
            resolveFetch = resolve
         })
         return pending
      })
      vi.stubGlobal('fetch', fetch)

      renderBasic()
      await openBrandDialog()
      await user().type(screen.getByLabelText('نام برند'), 'Nova')
      await user().click(screen.getByRole('button', { name: 'ساخت و انتخاب برند' }))

      expect(screen.getByLabelText('نام برند')).toBeDisabled()
      expect(
         screen.getByRole('button', { name: 'ساخت و انتخاب برند' })
      ).toBeDisabled()

      await act(async () => {
         resolveFetch?.(
            Response.json({ id: 'br2', title: 'Nova' }, { status: 201 })
         )
         await pending
      })

      await waitFor(() => {
         expect(screen.queryByLabelText('نام برند')).not.toBeInTheDocument()
      })
   })

   it('cancels and resets the dialog', async () => {
      renderBasic()
      await openBrandDialog()
      await user().type(screen.getByLabelText('نام برند'), 'Nova')
      await user().click(screen.getByRole('button', { name: 'انصراف' }))

      await openBrandDialog()
      expect(screen.getByLabelText('نام برند')).toHaveValue('')
   })

   it('ignores a second submit while one is in flight', async () => {
      const { toast } = await import('react-hot-toast')
      let resolveFetch: ((response: Response) => void) | undefined
      let pending: Promise<Response> | undefined
      const fetch = vi.fn(() => {
         pending = new Promise<Response>((resolve) => {
            resolveFetch = resolve
         })
         return pending
      })
      vi.stubGlobal('fetch', fetch)

      renderBasic()
      await openBrandDialog()
      await user().type(screen.getByLabelText('نام برند'), 'Nova')
      const createButton = screen.getByRole('button', { name: 'ساخت و انتخاب برند' })
      await user().click(createButton)
      /* The guard also covers programmatic submits, not just the
         visually disabled button. */
      act(() => {
         createButton.click()
      })

      await waitFor(() => { expect(resolveFetch).toBeTypeOf('function') })
      expect(fetch).toHaveBeenCalledTimes(1)
      await act(async () => {
         resolveFetch?.(Response.json({ id: 'br2', created: true }))
         await pending
      })
      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith(
            'برند ایجاد شد و انتخاب شد.'
         )
      })
   })

   it('ignores the Enter key while the title is blank', async () => {
      const fetch = vi.fn(() => Response.json({ id: 'br1' }))
      vi.stubGlobal('fetch', fetch)

      renderBasic()
      await openBrandDialog()
      /* The create button is disabled for a blank title, but Enter
         bypasses it — the guard in handleSubmit swallows the keystroke. */
      await user().type(screen.getByLabelText('نام برند'), ' '.repeat(3))
      await user().keyboard('{Enter}')

      expect(fetch).not.toHaveBeenCalled()
   })

   it('keeps create disabled for a blank title', async () => {
      renderBasic()
      await openBrandDialog()
      await user().type(screen.getByLabelText('نام برند'), ' '.repeat(3))

      expect(
         screen.getByRole('button', { name: 'ساخت و انتخاب برند' })
      ).toBeDisabled()
   })
})

describe('StepOrganization — category quick-create', () => {
   it('creates the category, checks it and notifies the page', async () => {
      const { toast } = await import('react-hot-toast')
      const onCategoryCreated = vi.fn()
      const fetch = vi.fn(
         () =>
            Response.json(
               { id: 'c3', title: 'Hats', created: true },
               { status: 201 }
            )
      )
      vi.stubGlobal('fetch', fetch)

      renderOrg({ categoryIds: ['c1'] }, onCategoryCreated)
      await openCategoryDialog()
      await user().type(screen.getByLabelText('عنوان'), 'Hats')
      await user().click(screen.getByRole('button', { name: 'ایجاد' }))

      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith(
            'دسته‌بندی ایجاد شد و انتخاب شد.'
         )
      })
      expect(fetch).toHaveBeenCalledWith(
         '/api/admin/categories/quick-create',
         expect.objectContaining({ method: 'POST' })
      )
      expect(probeOf('categoryIds')).toEqual(['c1', 'c3'])
      expect(onCategoryCreated).toHaveBeenCalled()
   })

   it('does not duplicate an already-checked category', async () => {
      const fetch = vi.fn(
         () =>
            Response.json({ id: 'c1', title: 'Shoes', created: false })
      )
      vi.stubGlobal('fetch', fetch)

      renderOrg({ categoryIds: ['c1'] })
      await openCategoryDialog()
      await user().type(screen.getByLabelText('عنوان'), 'Shoes')
      await user().click(screen.getByRole('button', { name: 'ایجاد' }))

      await waitFor(() => { expect(fetch).toHaveBeenCalled() })
      expect(probeOf('categoryIds')).toEqual(['c1'])
   })

   it('keeps the dialog open when the API rejects', async () => {
      const { toast } = await import('react-hot-toast')
      const fetch = vi.fn(
         () =>
            Response.json(
               { message: 'CATEGORY_CREATE_FAILED' },
               { status: 500 }
            )
      )
      vi.stubGlobal('fetch', fetch)

      renderOrg()
      await openCategoryDialog()
      await user().type(screen.getByLabelText('عنوان'), 'Hats')
      await user().click(screen.getByRole('button', { name: 'ایجاد' }))

      await waitFor(() => { expect(toast.error).toHaveBeenCalled() })
      expect(screen.getByLabelText('عنوان')).toHaveValue('Hats')
      expect(probeOf('categoryIds')).toEqual([])
   })
})
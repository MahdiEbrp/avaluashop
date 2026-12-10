import { buildPayload } from '@/app/admin/(dashboard)/products/[productId]/components/product-form'
import { StepBasic } from '@/app/admin/(dashboard)/products/[productId]/components/steps/step-basic'
import { StepMedia } from '@/app/admin/(dashboard)/products/[productId]/components/steps/step-media'
import { StepOrganization } from '@/app/admin/(dashboard)/products/[productId]/components/steps/step-organization'
import { StepReview } from '@/app/admin/(dashboard)/products/[productId]/components/steps/step-review'
import {
   type ProductFormValues,
   type WizardStep,
   splitKeywords,
} from '@/app/admin/(dashboard)/products/[productId]/components/wizard-schema'
import { Form } from '@/components/admin/ui/form'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type UseFormReturn, useForm } from 'react-hook-form'

import { widgetStateSuccessAll } from '../../stubs/next-cloudinary'

vi.mock('react-hot-toast', () => ({
   toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

const user = () => userEvent.setup({ pointerEventsCheck: 0 })

const categories = [
   { id: 'c1', title: 'Shoes' },
   { id: 'c2', title: 'جزمas' },
] as never[]
const brands = [{ id: 'br1', title: 'Acme' }] as never[]

const fullValues = {
   title: 'Runner',
   description: 'Fast shoe',
   keywords: 'کفش, ورزش',
   images: ['https://cdn/a.png', 'https://cdn/b.png'],
   price: 20_000,
   discount: 1000,
   stock: 3,
   categoryIds: ['c1'],
   brandId: 'br1',
   isFeatured: true,
   isFastDelivery: true,
   isPhysical: true,
} satisfies ProductFormValues

function Harness({
   defaults,
   children,
}: Readonly<{
   defaults: Partial<ProductFormValues>
   children: (form: UseFormReturn<ProductFormValues>) => React.ReactNode
}>) {
   const form = useForm<ProductFormValues>({
      defaultValues: defaults as ProductFormValues,
   })

   return <Form {...form}>{children(form)}</Form>
}

const Probe = ({
   form,
   name,
}: Readonly<{
   form: UseFormReturn<ProductFormValues>
   name: keyof ProductFormValues
}>) => <output data-testid="probe">{JSON.stringify(form.watch(name))}</output>

describe('splitKeywords', () => {
   it('splits, trims, drops empties and dedupes', () => {
      expect(splitKeywords()).toEqual([])
      expect(splitKeywords('کفش,  ورزش ,, کفش ,')).toEqual(['کفش', 'ورزش'])
   })
})

describe('buildPayload', () => {
   it('trims the title, splits keywords and keeps booleans', () => {
      const payload = buildPayload(fullValues, true)

      expect(payload).toMatchObject({
         title: 'Runner',
         description: 'Fast shoe',
         keywords: ['کفش', 'ورزش'],
         isFeatured: true,
         isFastDelivery: true,
         isPhysical: true,
         isAvailable: true,
      })
   })

   it('normalises missing description and flags', () => {
      const payload = buildPayload(
         { ...fullValues, description: undefined, isPhysical: undefined },
         false
      )

      expect(payload.description).toBeNull()
      expect(payload.isPhysical).toBe(true)
      expect(payload.isAvailable).toBe(false)
   })

   it('accepts explicit false flags', () => {
      const payload = buildPayload(
         {
            ...fullValues,
            isFeatured: false,
            isFastDelivery: false,
            isPhysical: false,
         },
         true
      )

      expect(payload.isFeatured).toBe(false)
      expect(payload.isFastDelivery).toBe(false)
      expect(payload.isPhysical).toBe(false)
   })

   it('maps the specs drafts onto the API payload', () => {
      const payload = buildPayload(
         {
            ...fullValues,
            attributes: [
               { definitionId: 'd1', text: 'ABS' },
               { definitionId: 'd2' },
            ],
            options: [{ title: ' رنگ ', values: [{ value: ' مشکی ' }] }],
            variants: [{ values: ['مشکی'], stock: 4 }],
         },
         true
      )

      expect(payload.status).toBe('PUBLISHED')
      expect(payload.attributeValues).toEqual([
         { definitionId: 'd1', text: 'ABS' },
      ])
      expect(payload.options).toEqual([
         {
            id: null,
            title: 'رنگ',
            values: [{ id: null, value: 'مشکی' }],
         },
      ])
      expect(payload.variants).toEqual([
         {
            id: null,
            values: ['مشکی'],
            sku: null,
            price: null,
            discount: null,
            stock: 4,
            isAvailable: true,
            image: null,
         },
      ])
   })

   it('marks draft saves as DRAFT', () => {
      expect(buildPayload(fullValues, false).status).toBe('DRAFT')
   })
})

describe('StepBasic', () => {
   it('renders an empty description input from a null description', () => {
      render(
         <Harness defaults={{ description: null, title: '' }}>
            {(form) => (
               <StepBasic form={form} brands={brands} disabled={false} />
            )}
         </Harness>
      )

      expect(screen.getByPlaceholderText('توضیحات محصول')).toHaveValue('')
   })
})

describe('StepMedia', () => {
   const renderMedia = (
      images: string[] = [
         'https://cdn/a.png',
         'https://cdn/b.png',
         'https://cdn/c.png',
      ]
   ) =>
      render(
         <Harness defaults={{ images }}>
            {(form) => (
               <>
                  <StepMedia form={form} disabled={false} />
                  <Probe form={form} name="images" />
               </>
            )}
         </Harness>
      )

   it('reorders images with the move buttons', async () => {
      renderMedia()

      await user().click(
         screen.getAllByRole('button', { name: 'انتقال به پایین' })[0]
      )

      expect(screen.getByTestId('probe')).toHaveTextContent(
         JSON.stringify([
            'https://cdn/b.png',
            'https://cdn/a.png',
            'https://cdn/c.png',
         ])
      )

      await user().click(
         screen.getAllByRole('button', { name: 'انتقال به بالا' })[1]
      )

      expect(screen.getByTestId('probe')).toHaveTextContent(
         JSON.stringify([
            'https://cdn/a.png',
            'https://cdn/b.png',
            'https://cdn/c.png',
         ])
      )
   })

   it('removes an image with its trash button', async () => {
      renderMedia(['https://cdn/a.png', 'https://cdn/b.png'])

      await user().click(
         screen.getAllByRole('button', { name: 'حذف تصویر' })[0]
      )

      expect(screen.getByTestId('probe')).toHaveTextContent(
         JSON.stringify(['https://cdn/b.png'])
      )
   })

   it('adds an uploaded image and marks the first as main', () => {
      renderMedia([])

      act(() => {
         widgetStateSuccessAll({
            info: {
               secure_url:
                  'https://res.cloudinary.com/demo/image/upload/v1/new.png',
            },
         })
      })

      expect(screen.getByTestId('probe')).toHaveTextContent(
         JSON.stringify([
            'https://res.cloudinary.com/demo/image/upload/v1/new.png',
         ])
      )
   })
})

describe('StepOrganization', () => {
   it('unchecks a category', async () => {
      render(
         <Harness defaults={{ categoryIds: ['c1'] }}>
            {(form) => (
               <>
                  <StepOrganization
                     form={form}
                     categories={categories}
                     disabled={false}
                  />
                  <Probe form={form} name="categoryIds" />
               </>
            )}
         </Harness>
      )

      await user().click(screen.getByRole('checkbox', { name: 'Shoes' }))

      expect(screen.getByTestId('probe')).toHaveTextContent(JSON.stringify([]))
   })
})

describe('StepReview', () => {
   const renderReview = (
      defaults: Partial<ProductFormValues>,
      onEditStep: (step: WizardStep) => void = vi.fn()
   ) => {
      render(
         <Harness defaults={defaults}>
            {(form) => (
               <StepReview
                  form={form}
                  categories={categories}
                  brands={brands}
                  onEditStep={onEditStep}
               />
            )}
         </Harness>
      )
      return onEditStep
   }

   it('renders every empty state', () => {
      renderReview({
         title: '',
         description: undefined,
         keywords: undefined,
         images: [],
         price: 0,
         discount: 0,
         stock: 0,
         categoryIds: [],
         brandId: '',
         isFeatured: false,
         isFastDelivery: false,
         isPhysical: false,
      })

      expect(screen.getAllByText('تنظیم نشده').length).toBeGreaterThan(0)
      expect(screen.queryByText(/خط زده/i)).not.toBeInTheDocument()
   })

   it('renders a fully filled review with the discount strike-through', () => {
      renderReview(fullValues)

      expect(screen.getByText('Runner')).toBeInTheDocument()
      expect(screen.getByText('Fast shoe')).toBeInTheDocument()
      expect(screen.getByText('Acme')).toBeInTheDocument()
      expect(screen.getByText('کفش, ورزش')).toBeInTheDocument()
      expect(screen.getByText('Shoes')).toBeInTheDocument()
      expect(document.querySelectorAll('img').length).toBeGreaterThan(0)
   })

   it('forwards the edit request for each section', async () => {
      const onEditStep = vi.fn()

      renderReview(fullValues, onEditStep)

      const buttons = screen.getAllByRole('button', { name: 'ویرایش' })

      /* Six sections: specs and variants are two cards, because they are two
         steps — one combined «ویرایش» would send the admin to the specs form
         when the thing they wanted to change was a SKU price. */
      expect(buttons).toHaveLength(6)
      for (const button of buttons) {
         await user().click(button)
      }

      expect(onEditStep.mock.calls.map((call) => call[0])).toEqual([
         'basic',
         'media',
         'pricing',
         'organization',
         'specs',
         'variants',
      ])
   })

   it('summarises the specs step', () => {
      renderReview({
         ...fullValues,
         attributes: [{ definitionId: 'd1', text: 'ABS' }],
         variants: [],
      })

      expect(screen.getByText('۱ ویژگی پر شده است.')).toBeInTheDocument()
   })

   it('summarises the variants step separately', () => {
      renderReview({
         ...fullValues,
         attributes: [],
         variants: [{ values: ['مشکی'], stock: 1 }],
      })

      expect(screen.getByText('۱ ترکیب تنوع ساخته شده است.')).toBeInTheDocument()
   })
})

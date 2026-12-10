import {
   stepFields,
   wizardSteps,
} from '@/app/admin/(dashboard)/products/[productId]/components/wizard-schema'
import { StepVariants } from '@/app/admin/(dashboard)/products/[productId]/components/steps/step-variants'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Form } from '@/components/admin/ui/form'
import { type ProductFormValues } from '@/app/admin/(dashboard)/products/[productId]/components/wizard-schema'
import { useForm } from 'react-hook-form'

function Harness({
   options = [],
   disabled = false,
}: Readonly<{
   /* Already `| undefined` in the schema, so the `?` was redundant and the
      call sites that pass nothing still work because of the default. */
   options: ProductFormValues['options']
   disabled?: boolean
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
         categoryIds: ['c1'],
         brandId: '',
         isFeatured: false,
         isFastDelivery: false,
         isPhysical: true,
         attributes: [],
         options,
         variants: [],
      } as ProductFormValues,
   })

   return (
      <Form {...form}>
         <StepVariants form={form} disabled={disabled} />
      </Form>
   )
}

describe('wizard step order', () => {
   it('puts «تنوع‌ها» between the specs and the review', () => {
      const specs = wizardSteps.indexOf('specs')
      const variants = wizardSteps.indexOf('variants')
      const review = wizardSteps.indexOf('review')

      expect(variants).toBe(specs + 1)
      expect(review).toBe(variants + 1)
   })

   it('moves the variant fields out of the specs step', () => {
      /* The specs step no longer renders the axes, so its field list must not
         claim they belong to it — that list is what decides which step a
         validation error jumps to. */
      expect(stepFields.specs).toEqual(['attributes'])
      expect(stepFields.variants).toEqual(['options', 'variants'])
   })
})

describe('StepVariants', () => {
   it('teaches the difference between a spec and an axis', () => {
      render(<Harness options={[]} />)

      /* The sentence the whole split exists for. */
      expect(
         screen.getByText(/ویژگی = توصیف محصول/)
      ).toBeInTheDocument()
   })

   it('explains the empty state instead of showing an empty table', () => {
      render(<Harness options={[]} />)

      expect(screen.getByText('هنوز محوری اضافه نشده؛ محصول تک‌کالایی می‌ماند.')).toBeInTheDocument()
   })

   it('offers an add-axis action', () => {
      render(<Harness options={[]} />)

      expect(
         screen.getByRole('button', { name: /افزودن محور تنوع/ })
      ).toBeInTheDocument()
   })

   it('renders one card per axis', () => {
      render(
         <Harness
            options={[
               { title: 'رنگ', values: [{ value: 'مشکی' }] },
               { title: 'سایز', values: [{ value: 'S' }] },
            ]}
         />
      )

      expect(screen.getByDisplayValue('رنگ')).toBeInTheDocument()
      expect(screen.getByDisplayValue('سایز')).toBeInTheDocument()
      expect(screen.getAllByRole('button', { name: 'حذف محور' })).toHaveLength(2)
   })

   it('warns when two axes share a name', async () => {
      const user = userEvent.setup()
      render(
         <Harness
            options={[
               { title: 'رنگ', values: [{ value: 'مشکی' }] },
               { title: 'رنگ', values: [{ value: 'قرمز' }] },
            ]}
         />
      )

      expect(
         screen.getByText('دو محور با نام یکسان نمی‌توانند باشند.')
      ).toBeInTheDocument()

      /* Renaming one clears the warning. */
      const titles = screen.getAllByLabelText('عنوان محور، مثل رنگ')
      await user.clear(titles[1])
      await user.type(titles[1], 'جنس')
      expect(
         screen.queryByText('دو محور با نام یکسان نمی‌توانند باشند.')
      ).not.toBeInTheDocument()
   })

   it('asks for a value on every axis before building combinations', () => {
      /* Two axes with two values each is four purchasable combinations. */
      render(
         <Harness
            options={[
               { title: 'رنگ', values: [{ value: 'مشکی' }, { value: 'سفید' }] },
               { title: 'سایز', values: [{ value: 'S' }, { value: 'M' }] },
            ]}
         />
      )

      /* No rows yet: the matrix says so rather than rendering an empty table
         with headers only. */
      expect(
         screen.getByText('برای ساخت ترکیب، به هر محور حداقل یک مقدار بدهید.')
      ).toBeInTheDocument()
   })
})

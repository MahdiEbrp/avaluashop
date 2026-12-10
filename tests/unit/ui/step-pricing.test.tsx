import { StepPricing } from '@/app/admin/(dashboard)/products/[productId]/components/steps/step-pricing'
import type { ProductFormValues } from '@/app/admin/(dashboard)/products/[productId]/components/wizard-schema'
import { Form } from '@/components/admin/ui/form'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type UseFormReturn, useForm } from 'react-hook-form'

const user = () => userEvent.setup({ pointerEventsCheck: 0 })

function Harness({
   defaults,
   probes = [],
   disabled = false,
}: Readonly<{
   defaults?: Partial<ProductFormValues>
   probes?: (keyof ProductFormValues)[]
   disabled?: boolean
}>) {
   const form = useForm<ProductFormValues>({
      defaultValues: {
         title: '',
         price: 0,
         discount: 0,
         stock: 0,
         ...defaults,
      } as ProductFormValues,
   })

   return (
      <Form {...form}>
         <StepPricing form={form} disabled={disabled} />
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

const box = (label: string) => screen.getByLabelText(label)

describe('StepPricing', () => {
   it('computes the final price and the saving from the two boxes', () => {
      render(<Harness defaults={{ price: 250_000, discount: 50_000 }} />)

      /* 250,000 − 50,000 = 200,000 toman, 50,000 kept by the shopper. */
      expect(screen.getByText('قیمت نهایی').parentElement).toHaveTextContent(
         '۲۰۰٬۰۰۰ تومان'
      )
      expect(screen.getByText('سود مشتری').parentElement).toHaveTextContent(
         '۵۰٬۰۰۰ تومان'
      )
   })

   it('never discounts past the price itself', () => {
      /* A discount larger than the price would produce a negative final price
         in the storefront; the step clamps it before the maths. */
      render(<Harness defaults={{ price: 100_000, discount: 250_000 }} />)

      expect(screen.getByText('قیمت نهایی').parentElement).toHaveTextContent(
         '۰ تومان'
      )
   })

   it('reads Persian digits typed into the price box', async () => {
      const events = user()
      render(<Harness probes={['price']} />)

      /* A `type="number"` input drops these entirely on a Persian layout. */
      await events.type(box('قیمت (تومان)'), '۲۵۰۰۰۰')

      expect(screen.getByTestId('price')).toHaveTextContent('250000')
   })

   it('treats a cleared price box as zero rather than NaN', async () => {
      const events = user()
      render(<Harness defaults={{ price: 250_000 }} probes={['price']} />)

      await events.clear(box('قیمت (تومان)'))

      /* `getPriceBreakdown(NaN, …)` would render «NaN تومان»; the step maps
         the empty parse back to 0. */
      expect(screen.getByText('قیمت نهایی').parentElement).toHaveTextContent(
         '۰ تومان'
      )
   })

   it('reads a discount typed in Persian digits', async () => {
      const events = user()
      render(
         <Harness defaults={{ price: 250_000 }} probes={['discount']} />
      )

      await events.type(box('تخفیف (تومان)'), '۵۰٬۰۰۰')

      expect(screen.getByTestId('discount')).toHaveTextContent('50000')
   })

   it('reads the stock box and reports whether the product is in stock', async () => {
      const events = user()
      render(<Harness probes={['stock']} />)

      expect(screen.getByText('ناموجود')).toBeInTheDocument()

      await events.type(box('موجودی انبار'), '۱۰')

      expect(screen.getByTestId('stock')).toHaveTextContent('10')
      expect(screen.getByText('موجود')).toBeInTheDocument()
   })

   it('counts a null stock as out of stock', () => {
      /* An absent value is not «موجود»: the storefront would sell nothing. */
      render(<Harness defaults={{ stock: null as never }} />)

      expect(screen.getByText('ناموجود')).toBeInTheDocument()
   })

   it('shows an empty box for a discount or stock that was never set', () => {
      /* A new product has no value at all — not zero — and the input has to
         render the placeholder rather than the string «undefined». */
      render(
         <Harness
            defaults={{
               price: undefined,
               discount: undefined,
               stock: undefined,
            }}
         />
      )

      expect(box('قیمت (تومان)')).toHaveValue('')
      expect(box('تخفیف (تومان)')).toHaveValue('')
      expect(box('موجودی انبار')).toHaveValue('')
      /* And the summary reads «۰ تومان», not «NaN تومان». */
      expect(screen.getByText('قیمت نهایی').parentElement).toHaveTextContent(
         '۰ تومان'
      )
   })

   it('clears the discount and the stock back to zero', async () => {
      const events = user()
      render(
         <Harness
            defaults={{ price: 250_000, discount: 50_000, stock: 10 }}
            probes={['discount', 'stock']}
         />
      )

      await events.clear(box('تخفیف (تومان)'))
      await events.clear(box('موجودی انبار'))

      /* Empty parses to nothing, and nothing means «no discount», not NaN. */
      expect(screen.getByTestId('discount')).toHaveTextContent('0')
      expect(screen.getByTestId('stock')).toHaveTextContent('0')
   })

   it('toggles the three product switches', async () => {
      const events = user()
      render(
         <Harness
            probes={['isFeatured', 'isFastDelivery', 'isPhysical']}
            defaults={{ isPhysical: true }}
         />
      )

      await events.click(screen.getByRole('checkbox', { name: 'محصول ویژه' }))
      await events.click(
         screen.getByRole('checkbox', { name: 'ارسال سریع' })
      )
      await events.click(
         screen.getByRole('checkbox', { name: 'محصول فیزیکی' })
      )

      expect(screen.getByTestId('isFeatured')).toHaveTextContent('true')
      expect(screen.getByTestId('isFastDelivery')).toHaveTextContent('true')
      expect(screen.getByTestId('isPhysical')).toHaveTextContent('false')
   })

   it('disables every control while the wizard is saving', () => {
      render(<Harness disabled />)

      expect(box('قیمت (تومان)')).toBeDisabled()
      expect(box('تخفیف (تومان)')).toBeDisabled()
      expect(box('موجودی انبار')).toBeDisabled()
      expect(screen.getByRole('checkbox', { name: 'محصول ویژه' })).toBeDisabled()
      expect(screen.getByRole('checkbox', { name: 'ارسال سریع' })).toBeDisabled()
      expect(screen.getByRole('checkbox', { name: 'محصول فیزیکی' })).toBeDisabled()
   })
})

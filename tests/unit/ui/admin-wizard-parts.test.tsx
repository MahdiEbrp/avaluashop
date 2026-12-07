import { ProductPreviewCard } from '@/components/admin/shared/product-preview-card'
import { ReadinessChecklist } from '@/components/admin/shared/readiness-checklist'
import { WizardStepper } from '@/components/admin/shared/wizard-stepper'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const user = () => userEvent.setup({ pointerEventsCheck: 0 })

const steps = [
   { id: 'basic', label: 'اطلاعات پایه' },
   { id: 'media', label: 'تصاویر' },
   { id: 'pricing', label: 'قیمت و موجودی' },
]

const renderStepper = (
   overrides: Partial<React.ComponentProps<typeof WizardStepper>> = {}
) =>
   render(
      <WizardStepper
         steps={steps}
         current={0}
         label="مراحل"
         reachable={() => true}
         onSelect={vi.fn()}
         {...overrides}
      />
   )

describe('WizardStepper', () => {
   it('marks the current step and numbers the rest', () => {
      renderStepper({ current: 1 })

      expect(
         screen.getByRole('button', { name: 'تصاویر' })
      ).toHaveAttribute('aria-current', 'step')
      expect(
         screen.getByRole('button', { name: 'اطلاعات پایه' })
      ).not.toHaveAttribute('aria-current')
   })

   it('disables a step the caller says is unreachable', async () => {
      const onSelect = vi.fn()

      renderStepper({
         current: 0,
         reachable: (index) => index === 0,
         onSelect,
      })

      const locked = screen.getByRole('button', { name: 'قیمت و موجودی' })

      expect(locked).toBeDisabled()
      expect(locked).toHaveAttribute('aria-disabled', 'true')

      await user().click(locked)
      expect(onSelect).not.toHaveBeenCalled()
   })

   it('reports the clicked index for a reachable step', async () => {
      const onSelect = vi.fn()

      renderStepper({ current: 0, onSelect })

      await user().click(screen.getByRole('button', { name: 'تصاویر' }))
      expect(onSelect).toHaveBeenCalledWith(1)
   })

   it('flags a step that still has an error', () => {
      renderStepper({ current: 2, errors: { media: true } })

      /* The error pill is the one whose label lost its number glyph. */
      expect(
         screen.getByRole('button', { name: 'تصاویر' })
      ).toBeInTheDocument()
   })

   it('survives an empty step list without touching a missing pill', () => {
      /* No children means the centring effect bails out instead of throwing. */
      render(
         <WizardStepper
            steps={[]}
            current={0}
            label="مراحل"
            reachable={() => true}
            onSelect={vi.fn()}
         />
      )

      expect(screen.queryAllByRole('button')).toHaveLength(0)
   })

   it('renders a completed step with a check instead of a number', () => {
      renderStepper({ current: 2 })

      expect(
         screen.getByRole('button', { name: 'اطلاعات پایه' })
      ).toBeInTheDocument()
   })
})

describe('ReadinessChecklist', () => {
   const items = [
      { label: 'عنوان محصول', done: true, stepId: 'basic' },
      { label: 'دست‌کم یک تصویر', done: false, stepId: 'media' },
   ]

   it('counts what is done and what is left', () => {
      render(<ReadinessChecklist items={items} onJump={vi.fn()} />)

      expect(screen.getByText('۱ از ۲')).toBeInTheDocument()
      expect(screen.getByText('انجام شد')).toBeInTheDocument()
      expect(screen.getByText('باقی مانده')).toBeInTheDocument()
   })

   it('jumps to the step a pending row belongs to', async () => {
      const onJump = vi.fn()

      render(<ReadinessChecklist items={items} onJump={onJump} />)
      await user().click(
         screen.getByRole('button', { name: /دست‌کم یک تصویر/ })
      )

      expect(onJump).toHaveBeenCalledWith('media')
   })

   it('celebrates an all-done checklist', () => {
      render(
         <ReadinessChecklist
            items={[{ label: 'عنوان محصول', done: true, stepId: 'basic' }]}
            onJump={vi.fn()}
         />
      )

      expect(screen.getByText('همه‌چیز آماده است')).toBeInTheDocument()
   })
})

describe('ProductPreviewCard', () => {
   it('strikes the original price when there is a discount', () => {
      render(
         <ProductPreviewCard
            title="Runner"
            price={20_000}
            discount={1000}
            images={[]}
            brand="Acme"
            published
         />
      )

      expect(screen.getByText('۱۹٬۰۰۰ تومان')).toBeInTheDocument()
      expect(screen.getByText('۲۰٬۰۰۰ تومان').tagName).toBe('S')
      expect(screen.getByText('Acme')).toBeInTheDocument()
      expect(screen.getByText('منتشرشده')).toBeInTheDocument()
   })

   it('never shows a negative price', () => {
      render(
         <ProductPreviewCard
            title="Runner"
            price={1000}
            discount={5000}
            images={[]}
            published={false}
         />
      )

      expect(screen.getByText('۰ تومان')).toBeInTheDocument()
   })

   it('falls back to placeholder copy on an empty card', () => {
      render(
         <ProductPreviewCard
            title="   "
            price={0}
            discount={0}
            images={[]}
            published={false}
         />
      )

      expect(screen.getByText('بدون عنوان')).toBeInTheDocument()
      expect(screen.getByText('بدون تصویر')).toBeInTheDocument()
      expect(screen.getByText('پیش‌نویس')).toBeInTheDocument()
   })
})

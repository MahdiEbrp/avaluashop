import { ColorPicker } from '@/components/admin/color-picker'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const user = () => userEvent.setup({ pointerEventsCheck: 0 })

function renderPicker(overrides: Partial<Parameters<typeof ColorPicker>[0]> = {}) {
   const onChange = vi.fn()
   const onPickName = vi.fn()
   render(
      <ColorPicker
         value=""
         onChange={onChange}
         onPickName={onPickName}
         {...overrides}
      />
   )
   return { onChange, onPickName }
}

describe('ColorPicker', () => {
   it('renders the palette as a labelled group', () => {
      renderPicker()

      const group = screen.getByRole('group', { name: 'انتخاب رنگ' })
      expect(group).toBeInTheDocument()
      expect(
         screen.getByRole('button', { name: 'قرمز' })
      ).toBeInTheDocument()
   })

   it('reports the hex and the colour name on a swatch click', () => {
      const { onChange, onPickName } = renderPicker()

      return user()
         .click(screen.getByRole('button', { name: 'قرمز' }))
         .then(() => {
            expect(onChange).toHaveBeenCalledWith('#DC2626')
            /* The name travels with the hex so the caller can fill the option
               label; the picker never writes the label itself. */
            expect(onPickName).toHaveBeenCalledWith('قرمز')
         })
   })

   it('marks only the chosen swatch as pressed', () => {
      renderPicker({ value: '#16A34A' })

      expect(screen.getByRole('button', { name: 'سبز' })).toHaveAttribute(
         'aria-pressed',
         'true'
      )
      expect(screen.getByRole('button', { name: 'قرمز' })).toHaveAttribute(
         'aria-pressed',
         'false'
      )
      /* A lowercase stored value still matches the palette. */
      expect(screen.getByRole('button', { name: 'سبز' })).toHaveAttribute(
         'aria-pressed',
         'true'
      )
   })

   it('shows a dark check on light swatches and a light check on dark ones', () => {
      renderPicker({ value: '#FFFFFF' })

      const check = screen
         .getByRole('button', { name: 'سفید' })
         .querySelector('svg')
      /* jsdom reports `currentColor`; the class is what carries the choice. */
      expect(check).toHaveClass('text-black')

      render(<ColorPicker value="#000000" onChange={vi.fn()} />)
      const blackChecks = screen.getAllByRole('button', { name: 'مشکی' })
      const darkCheck = blackChecks.at(-1)?.querySelector('svg')
      expect(darkCheck).toHaveClass('text-white')
   })

   it('accepts a bare hex and prefixes it', async () => {
      const { onChange } = renderPicker()

      await user().type(screen.getByLabelText('کد رنگ'), '7C3AED')

      /* Each keystroke is normalised, so the final full value is what sticks. */
      expect(onChange).toHaveBeenLastCalledWith('#7C3AED')
   })

   it('clears the value when the hex input is emptied', async () => {
      const { onChange } = renderPicker({ value: '#7C3AED' })

      await user().clear(screen.getByLabelText('کد رنگ'))

      expect(onChange).toHaveBeenCalledWith('')
   })

   it('ignores keystrokes that cannot become a hex', async () => {
      const { onChange } = renderPicker()

      await user().type(screen.getByLabelText('کد رنگ'), 'xyz')

      expect(onChange).not.toHaveBeenCalled()
   })

   it('reports the value chosen in the native picker', () => {
      const { onChange } = renderPicker()

      const native = screen.getByLabelText('انتخاب رنگ دلخواه')
      expect(native).toHaveAttribute('type', 'color')

      /* `fireEvent`, because jsdom cannot open the OS colour dialog — the
         handler contract is the part worth pinning. */
      fireEvent.change(native, { target: { value: '#123abc' } })

      expect(onChange).toHaveBeenCalledWith('#123ABC')
   })

   it('drops a half-typed hex when the field loses focus', async () => {
      const { onChange } = renderPicker()

      const hex = screen.getByLabelText('کد رنگ')
      await user().type(hex, '7C3')
      /* A partial value stays in the field while typing… */
      expect(hex).toHaveValue('#7C3')
      /* …but nothing incomplete was reported to the form. */
      expect(onChange).not.toHaveBeenCalled()

      await user().tab()

      /* Blurring falls back to what the parent actually holds. */
      expect(hex).toHaveValue('')
   })

   it('disables every control while the form is saving', () => {
      renderPicker({ disabled: true })

      for (const swatch of screen.getAllByRole('button')) {
         expect(swatch).toBeDisabled()
      }
      expect(screen.getByLabelText('کد رنگ')).toBeDisabled()
      expect(screen.getByLabelText('انتخاب رنگ دلخواه')).toBeDisabled()
   })
})

import {
   deriveOptionValue,
   emptyOption,
   type OptionDraft,
   OptionDeleteGuard,
   OptionEditor,
} from '@/app/admin/(dashboard)/attributes/components/option-editor'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'

const option = (overrides: Partial<OptionDraft> = {}): OptionDraft => ({
   ...emptyOption(),
   label: 'مشکی',
   value: 'black',
   ...overrides,
})

/**
 * The editor is controlled; this host keeps the state so a click actually
 * re-renders, which is what the assertions below observe.
 */
function Host({
   initial,
   attributeType = 'SINGLE_SELECT',
   onChange,
}: Readonly<{
   initial: OptionDraft[]
   attributeType?: string
   onChange?: (next: OptionDraft[]) => void
}>) {
   const [options, setOptions] = useState(initial)

   return (
      <OptionEditor
         options={options}
         attributeType={attributeType}
         onChange={(next) => {
            setOptions(next)
            onChange?.(next)
         }}
      />
   )
}

describe('deriveOptionValue', () => {
   it('lowercases and underscore-separates Latin words', () => {
      expect(deriveOptionValue('Dark Blue')).toBe('dark_blue')
      expect(deriveOptionValue('  XL  ')).toBe('xl')
   })

   it('strips characters that are not addressable in a value', () => {
      expect(deriveOptionValue('a/b?c')).toBe('a_b_c')
   })

   it('returns an empty string for a Persian label', () => {
      /* There is no transliteration that two runs would agree on, so the
         field is left for the operator rather than filled with a guess. */
      expect(deriveOptionValue('مشکی')).toBe('')
   })

   it('caps the length', () => {
      expect(deriveOptionValue('a'.repeat(200))).toHaveLength(100)
   })
})

describe('OptionEditor', () => {
   it('adds an empty row', async () => {
      const onChange = vi.fn()
      const user = userEvent.setup()
      render(<Host initial={[option()]} onChange={onChange} />)

      await user.click(screen.getByRole('button', { name: 'افزودن مقدار' }))

      expect(onChange).toHaveBeenCalledTimes(1)
      expect(onChange.mock.calls[0][0]).toHaveLength(2)
   })

   it('moves a row up and keeps the order in the emitted array', async () => {
      const onChange = vi.fn()
      const user = userEvent.setup()
      render(
         <Host
            initial={[
               option({ id: 'o1', label: 'مشکی', value: 'black' }),
               option({ id: 'o2', label: 'سفید', value: 'white' }),
            ]}
            onChange={onChange}
         />
      )

      /* The accessible name carries the position, so «بالا بردن ۲» is
         unambiguous to a screen reader. */
      await user.click(screen.getByRole('button', { name: 'بالا بردن ۲' }))

      const next = onChange.mock.calls[0][0] as OptionDraft[]
      expect(next.map((row) => row.value)).toEqual(['white', 'black'])
   })

   it('disables the first up and the last down', () => {
      render(
         <Host
            initial={[
               option({ id: 'o1', value: 'a' }),
               option({ id: 'o2', value: 'b' }),
            ]}
         />
      )

      expect(screen.getByRole('button', { name: 'بالا بردن ۱' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'پایین آوردن ۲' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'بالا بردن ۲' })).toBeEnabled()
      expect(screen.getByRole('button', { name: 'پایین آوردن ۱' })).toBeEnabled()
   })

   it('removes a row', async () => {
      const onChange = vi.fn()
      const user = userEvent.setup()
      render(
         <Host
            initial={[
               option({ id: 'o1', value: 'a' }),
               option({ id: 'o2', value: 'b' }),
            ]}
            onChange={onChange}
         />
      )

      await user.click(screen.getByRole('button', { name: 'حذف مقدار ۱' }))

      const next = onChange.mock.calls[0][0] as OptionDraft[]
      expect(next.map((row) => row.value)).toEqual(['b'])
   })

   it('derives the value from the label until the operator edits it', async () => {
      const onChange = vi.fn()
      const user = userEvent.setup()
      render(<Host initial={[emptyOption()]} onChange={onChange} />)

      const [labelInput] = screen.getAllByRole('textbox')
      await user.type(labelInput, 'Navy')

      const next = onChange.mock.calls.at(-1)?.[0] as OptionDraft[]
      expect(next[0].value).toBe('navy')
   })

   it('stops deriving once the value has been edited by hand', async () => {
      const onChange = vi.fn()
      const user = userEvent.setup()
      render(<Host initial={[emptyOption()]} onChange={onChange} />)

      const [labelInput, valueInput] = screen.getAllByRole('textbox')
      await user.type(valueInput, 'nv')
      await user.type(labelInput, 'Navy')

      const next = onChange.mock.calls.at(-1)?.[0] as OptionDraft[]
      expect(next[0].value).toBe('nv')
   })

   it('moves a row down and keeps the order in the emitted array', async () => {
      const onChange = vi.fn()
      const user = userEvent.setup()
      render(
         <Host
            initial={[
               option({ id: 'o1', label: 'مشکی', value: 'black' }),
               option({ id: 'o2', label: 'سفید', value: 'white' }),
            ]}
            onChange={onChange}
         />
      )

      await user.click(screen.getByRole('button', { name: 'پایین آوردن ۱' }))

      const next = onChange.mock.calls[0][0] as OptionDraft[]
      expect(next.map((row) => row.value)).toEqual(['white', 'black'])
   })

   it('reports the picked colour and clears it when the hex is emptied', async () => {
      const onChange = vi.fn()
      const user = userEvent.setup()
      render(
         <Host
            initial={[option({ colorCode: '#000000' })]}
            attributeType="COLOR"
            onChange={onChange}
         />
      )

      /* A swatch that is NOT the starting colour, so the assertion cannot
         pass by standing still; then the free-form field, where `null` — not
         `''` — is what the API stores for "no colour". */
      const group = screen.getByRole('group', { name: 'انتخاب رنگ' })
      await user.click(within(group).getByRole('button', { name: 'سفید' }))
      expect(
         (onChange.mock.calls.at(-1)?.[0] as OptionDraft[])[0].colorCode
      ).toBe('#FFFFFF')

      /* The free-form hex field, named by its placeholder rather than by
         position: the label and value fields come first. */
      await user.clear(screen.getByPlaceholderText('#RRGGBB'))
      expect(
         (onChange.mock.calls.at(-1)?.[0] as OptionDraft[])[0].colorCode
      ).toBeNull()
   })

   it('edits one row without touching its neighbours', async () => {
      const onChange = vi.fn()
      const user = userEvent.setup()
      render(
         <Host
            initial={[
               option({ id: 'o1', label: 'مشکی', value: 'black' }),
               option({ id: 'o2', label: 'سفید', value: 'white' }),
            ]}
            onChange={onChange}
         />
      )

      /* Both rows carry a field labelled «مقدار»; the second belongs to the
         second row. */
      await user.type(screen.getAllByLabelText('مقدار')[1], '!')

      const next = onChange.mock.calls.at(-1)?.[0] as OptionDraft[]
      expect(next[0]).toEqual(option({ id: 'o1', label: 'مشکی', value: 'black' }))
      expect(next[1].value).toBe('white!')
   })

   it('shows the colour picker only for the COLOR type', () => {
      const { rerender } = render(
         <Host initial={[option()]} attributeType="SINGLE_SELECT" />
      )
      expect(screen.queryByText('رنگ')).not.toBeInTheDocument()

      rerender(<Host initial={[option()]} attributeType="COLOR" />)
      expect(screen.getAllByText('رنگ').length).toBeGreaterThan(0)
   })

   it('warns when an option is already used by products', () => {
      render(<Host initial={[option({ usage: 7 })]} />)

      expect(screen.getByText('این مقدار در ۷ محصول استفاده شده است.')).toBeInTheDocument()
   })

   it('shows an empty state when there are no options yet', () => {
      render(<Host initial={[]} />)

      expect(screen.getByText('هنوز مقداری اضافه نشده.')).toBeInTheDocument()
   })
})

describe('OptionDeleteGuard', () => {
   it('names the usage count in the confirmation body', () => {
      render(
         <OptionDeleteGuard
            open
            onOpenChange={vi.fn()}
            usage={12}
            onConfirm={vi.fn()}
         />
      )

      expect(
         screen.getByText('این مقدار در ۱۲ محصول استفاده شده است.')
      ).toBeInTheDocument()
   })
})

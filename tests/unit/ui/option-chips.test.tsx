import {
   OPTION_SEARCH_THRESHOLD,
   OptionChips,
   filterOptions,
   foldPersian,
} from '@/app/admin/(dashboard)/products/[productId]/components/steps/option-chips'
import type { AdminAttributeDefinition } from '@/lib/product-wizard'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const option = (index: number, label = `گزینهٔ ${index}`) => ({
   id: `o${index}`,
   label,
   value: label,
   colorCode: null,
   sortOrder: index,
})

const definition = (
   overrides: Partial<AdminAttributeDefinition> = {}
): AdminAttributeDefinition =>
   ({
      id: 'd',
      name: 'رنگ',
      type: 'SINGLE_SELECT',
      unit: null,
      isFilterable: false,
      isRequired: false,
      isActive: true,
      showOnProductPage: true,
      options: [],
      categories: [],
      ...overrides,
   })

describe('foldPersian', () => {
   it('folds the Arabic letter variants that look identical', () => {
      /* A name pasted from Word carries «ك» (U+0643), not «ک» (U+06A9). */
      expect(foldPersian('كرمرنگ')).toBe(foldPersian('کرم‌رنگ'))
   })

   it('drops the zero-width non-joiner', () => {
      expect(foldPersian('کرم‌رنگ')).toBe('کرمرنگ')
   })

   it('folds alef with hamza', () => {
      expect(foldPersian('آبی')).toBe(foldPersian('ابی'))
   })

   it('lowercases Latin text', () => {
      expect(foldPersian('Navy Blue')).toBe('navy blue')
   })

   it('trims the ends', () => {
      expect(foldPersian('  کرم  ')).toBe('کرم')
   })
})

describe('filterOptions', () => {
   const options = [
      option(1, 'مشکی'),
      option(2, 'سفید'),
      option(3, 'کرم'),
      option(4, 'سرمه‌ای'),
   ]

   it('keeps every option when the term is blank', () => {
      expect(filterOptions(options, ' '.repeat(3))).toHaveLength(4)
   })

   it('matches a substring', () => {
      expect(filterOptions(options, 'سف').map((o) => o.label)).toEqual(['سفید'])
   })

   it('matches across the Arabic kaf', () => {
      expect(filterOptions(options, 'كرم').map((o) => o.label)).toEqual(['کرم'])
   })

   it('matches in the middle of a word', () => {
      expect(filterOptions(options, 'مه').map((o) => o.label)).toEqual([
         'سرمه‌ای',
      ])
   })

   it('returns nothing when nothing matches', () => {
      expect(filterOptions(options, 'zzz')).toEqual([])
   })
})

describe('OptionChips', () => {
   const many = Array.from({ length: OPTION_SEARCH_THRESHOLD + 1 }, (_, index) =>
      option(index + 1)
   )

   it('shows no search box for a short list', () => {
      /* A filter above four chips is a worse four chips. */
      render(
         <OptionChips
            definition={definition({ options: many.slice(0, 4) })}
            selected={[]}
            disabled={false}
            onSelect={vi.fn()}
         />
      )

      expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
   })

   it('shows a search box past the threshold', () => {
      render(
         <OptionChips
            definition={definition({ options: many })}
            selected={[]}
            disabled={false}
            onSelect={vi.fn()}
         />
      )

      expect(
         screen.getByRole('searchbox', { name: /جست‌وجو در گزینه‌های رنگ/ })
      ).toBeInTheDocument()
   })

   it('filters the chips as the admin types', async () => {
      const user = userEvent.setup()

      render(
         <OptionChips
            definition={definition({ options: many })}
            selected={[]}
            disabled={false}
            onSelect={vi.fn()}
         />
      )

      /* A Persian digit query finds the option whose label ends in the same
         number. */
      await user.type(screen.getByRole('searchbox'), '۱۲')

      const labels = screen
         .getAllByRole('button')
         .map((chip) => chip.getAttribute('aria-label'))

      expect(labels).toEqual(['گزینهٔ 12'])
   })

   it('says how many options survived the filter', async () => {
      const user = userEvent.setup()

      render(
         <OptionChips
            definition={definition({ options: many })}
            selected={[]}
            disabled={false}
            onSelect={vi.fn()}
         />
      )

      await user.type(screen.getByRole('searchbox'), 'گزینهٔ ۱۲')

      expect(screen.getByText('۱ از ۱۳')).toBeInTheDocument()
   })

   it('explains an empty result instead of showing a blank cloud', async () => {
      const user = userEvent.setup()

      render(
         <OptionChips
            definition={definition({ options: many })}
            selected={[]}
            disabled={false}
            onSelect={vi.fn()}
         />
      )

      await user.type(screen.getByRole('searchbox'), 'هیچ‌چیز')

      expect(
         screen.getByText('گزینه‌ای با این نام پیدا نشد.')
      ).toBeInTheDocument()
   })

   it('reports a single-select press as a whole new list', async () => {
      /* The chips do not know how to merge; they hand back the list and let
         `toggleSingleOption` / the multi-select branch decide. */
      const user = userEvent.setup()
      const onSelect = vi.fn()

      render(
         <OptionChips
            definition={definition({ options: [option(1, 'مشکی')] })}
            selected={['o1']}
            disabled={false}
            onSelect={onSelect}
         />
      )

      await user.click(screen.getByRole('button', { name: 'مشکی' }))

      expect(onSelect).toHaveBeenCalledWith([])
   })

   it('adds to a multi-select list', async () => {
      const user = userEvent.setup()
      const onSelect = vi.fn()

      render(
         <OptionChips
            definition={definition({
               type: 'MULTI_SELECT',
               options: [option(1, 'مشکی'), option(2, 'سفید')],
            })}
            selected={['o1']}
            disabled={false}
            onSelect={onSelect}
         />
      )

      await user.click(screen.getByRole('button', { name: 'سفید' }))

      expect(onSelect).toHaveBeenCalledWith(['o1', 'o2'])
   })

   it('removes from a multi-select list', async () => {
      const user = userEvent.setup()
      const onSelect = vi.fn()

      render(
         <OptionChips
            definition={definition({
               type: 'MULTI_SELECT',
               options: [option(1, 'مشکی')],
            })}
            selected={['o1']}
            disabled={false}
            onSelect={onSelect}
         />
      )

      await user.click(screen.getByRole('button', { name: 'مشکی' }))

      expect(onSelect).toHaveBeenCalledWith([])
   })

   it('does nothing while the step is disabled', async () => {
      const user = userEvent.setup()
      const onSelect = vi.fn()

      render(
         <OptionChips
            definition={definition({ options: [option(1, 'مشکی')] })}
            selected={[]}
            disabled
            onSelect={onSelect}
         />
      )

      await user.click(screen.getByRole('button', { name: 'مشکی' }))

      expect(onSelect).not.toHaveBeenCalled()
   })

   it('marks the selected chip for assistive tech', () => {
      render(
         <OptionChips
            definition={definition({ options: [option(1, 'مشکی')] })}
            selected={['o1']}
            disabled={false}
            onSelect={vi.fn()}
         />
      )

      expect(screen.getByRole('button', { name: 'مشکی' })).toHaveAttribute(
         'aria-pressed',
         'true'
      )
   })
})

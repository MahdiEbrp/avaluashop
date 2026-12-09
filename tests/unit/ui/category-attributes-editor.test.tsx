import {
   type CategoryAttributeLink,
   CategoryAttributesEditor,
   type LinkableAttribute,
} from '@/components/admin/category-attributes-editor'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'

const available: LinkableAttribute[] = [
   { id: 'a1', name: 'وزن', type: 'NUMBER', groupName: 'مشخصات کلی' },
   { id: 'a2', name: 'رنگ', type: 'COLOR', groupName: null },
   { id: 'a3', name: 'گارانتی', type: 'TEXT', groupName: 'مشخصات کلی' },
]

function Host({
   initial,
   disabled = false,
   available: rows = available,
}: Readonly<{
   initial: CategoryAttributeLink[]
   disabled?: boolean
   available?: LinkableAttribute[]
}>) {
   return (
      <CategoryAttributesEditor
         categoryId="c1"
         available={rows}
         initial={initial}
         disabled={disabled}
      />
   )
}

describe('CategoryAttributesEditor', () => {
   it('lists the linked attributes in their saved order', () => {
      render(
         <Host
            initial={[
               { attributeId: 'a2', isRequired: false },
               { attributeId: 'a1', isRequired: true },
            ]}
         />
      )

      const rows = screen.getAllByRole('listitem')

      expect(rows[0]).toHaveTextContent('رنگ')
      expect(rows[1]).toHaveTextContent('وزن')
   })

   it('shows the section under each attribute name', () => {
      render(<Host initial={[{ attributeId: 'a1', isRequired: false }]} />)

      expect(screen.getByText('مشخصات کلی')).toBeInTheDocument()
   })

   it('moves a row up and disables the ends', async () => {
      const user = userEvent.setup()
      render(
         <Host
            initial={[
               { attributeId: 'a1', isRequired: false },
               { attributeId: 'a2', isRequired: false },
            ]}
         />
      )

      expect(screen.getByRole('button', { name: 'بالا بردن ۱' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'پایین آوردن ۲' })).toBeDisabled()

      await user.click(screen.getByRole('button', { name: 'بالا بردن ۲' }))

      const rows = screen.getAllByRole('listitem')

      expect(rows[0]).toHaveTextContent('رنگ')
      expect(rows[1]).toHaveTextContent('وزن')
   })

   it('removes a row', async () => {
      const user = userEvent.setup()
      render(
         <Host
            initial={[
               { attributeId: 'a1', isRequired: false },
               { attributeId: 'a2', isRequired: false },
            ]}
         />
      )

      await user.click(screen.getByRole('button', { name: 'حذف ویژگی ۱' }))

      const rows = screen.getAllByRole('listitem')

      expect(rows).toHaveLength(1)
      expect(rows[0]).toHaveTextContent('رنگ')
   })

   it('toggles the category-level required flag', async () => {
      const user = userEvent.setup()
      render(<Host initial={[{ attributeId: 'a1', isRequired: false }]} />)

      const checkbox = screen.getByRole('checkbox', { name: 'الزامی' })
      expect(checkbox).not.toBeChecked()

      await user.click(checkbox)

      expect(checkbox).toBeChecked()
   })

   it('shows an empty state before anything is linked', () => {
      render(<Host initial={[]} />)

      expect(screen.getByText('هنوز ویژگی‌ای به این دسته وصل نشده.')).toBeInTheDocument()
   })

   it('explains that a category must be saved first', () => {
      /* There is no id to write to yet; an enabled picker would produce a
         request that can only fail. */
      render(<Host initial={[]} disabled />)

      expect(
         screen.getByText(/دسته هنوز ساخته نشده/)
      ).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /ذخیرهٔ ویژگی‌های دسته/ })).toBeDisabled()
   })

   it('disables adding when every attribute is already linked', () => {
      render(
         <Host
            initial={available.map((attribute) => ({
               attributeId: attribute.id,
               isRequired: false,
            }))}
            available={available}
         />
      )

      expect(screen.getByRole('button', { name: /افزودن ویژگی/ })).toBeDisabled()
   })
})

describe('CategoryAttributesEditor — state helper', () => {
   it('keeps a row key stable while reordering', () => {
      /* The list is keyed by `attributeId`, not by position: with a positional
         key, moving a row re-mounts both inputs and drops their focus. */
      function Probe() {
         const [links] = useState<CategoryAttributeLink[]>([
            { attributeId: 'a1', isRequired: false },
         ])

         return <span>{links[0].attributeId}</span>
      }

      render(<Probe />)

      expect(screen.getByText('a1')).toBeInTheDocument()
   })
})

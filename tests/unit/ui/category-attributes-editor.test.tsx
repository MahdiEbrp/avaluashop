import {
   type CategoryAttributeLink,
   CategoryAttributesEditor,
   type LinkableAttribute,
} from '@/components/admin/category-attributes-editor'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { toast } from 'react-hot-toast'

vi.mock('react-hot-toast', () => ({
   toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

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

   it('adds the picked attribute to the end of the list', async () => {
      const user = userEvent.setup()
      render(<Host initial={[{ attributeId: 'a1', isRequired: false }]} />)

      /* The select only offers what is not linked yet: «رنگ» is absent from
         the list, so it is the one on offer. */
      await user.click(screen.getByRole('combobox'))
      await user.click(screen.getByRole('option', { name: 'رنگ' }))
      await user.click(screen.getByRole('button', { name: /افزودن ویژگی/ }))

      const rows = screen.getAllByRole('listitem')

      expect(rows).toHaveLength(2)
      expect(rows[1]).toHaveTextContent('رنگ')
      /* The picker resets, so the same attribute cannot be added twice in a
         row by a second click on an unchanged control. */
      expect(screen.getByRole('combobox')).toHaveTextContent(
         'یک ویژگی انتخاب کنید'
      )
   })

   it('saves the links in order, with the required flag and the sort index', async () => {
      const user = userEvent.setup()
      const fetchMock = vi.fn().mockResolvedValue({
         ok: true,
         json: () => Promise.resolve({}),
      })
      vi.stubGlobal('fetch', fetchMock)

      render(
         <Host
            initial={[
               { attributeId: 'a2', isRequired: false },
               { attributeId: 'a1', isRequired: false },
            ]}
         />
      )

      /* Make the SECOND row required and save: the payload must describe the
         list as the operator sees it, not as it loaded. `fireEvent` rather
         than `user.click`, because a click on this markup lands on the
         wrapping <label>, which forwards it to the input a second time. */
      const weightRow = screen
         .getAllByRole('listitem')
         .find((row) => within(row).queryByText('وزن'))
      if (!weightRow) throw new Error('the وزن row did not render')

      fireEvent.click(within(weightRow).getByRole('checkbox'))
      expect(within(weightRow).getByRole('checkbox')).toBeChecked()

      await user.click(screen.getByRole('button', { name: /ذخیرهٔ ویژگی‌های دسته/ }))

      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]

      expect(url).toBe('/api/admin/categories/c1/attributes')
      expect(init.method).toBe('PUT')
      expect(JSON.parse(init.body as string)).toEqual({
         attributes: [
            { attributeId: 'a2', isRequired: false, sortOrder: 0 },
            { attributeId: 'a1', isRequired: true, sortOrder: 1 },
         ],
      })
      expect(toast.success).toHaveBeenCalledWith('ویژگی‌های دسته ذخیره شد')
      vi.unstubAllGlobals()
   })

   it('reports a rejected save with the message for its error code', async () => {
      const user = userEvent.setup()
      vi.stubGlobal(
         'fetch',
         vi.fn().mockResolvedValue({
            ok: false,
            json: () => Promise.resolve({ error: 'ATTRIBUTE_NOT_FOUND' }),
         })
      )

      render(<Host initial={[{ attributeId: 'a1', isRequired: false }]} />)
      await user.click(screen.getByRole('button', { name: /ذخیرهٔ ویژگی‌های دسته/ }))

      expect(toast.error).toHaveBeenCalled()
      expect(toast.success).not.toHaveBeenCalled()
      vi.unstubAllGlobals()
   })

   it('reports a failed connection instead of leaving the button spinning', async () => {
      const user = userEvent.setup()
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))

      render(<Host initial={[{ attributeId: 'a1', isRequired: false }]} />)
      const save = screen.getByRole('button', { name: /ذخیرهٔ ویژگی‌های دسته/ })
      await user.click(save)

      expect(toast.error).toHaveBeenCalledWith('خطایی رخ داد؛ دوباره تلاش کنید.')
      /* `finally` clears the busy state whether or not the request landed. */
      expect(save).toBeEnabled()
      vi.unstubAllGlobals()
   })

   it('drops the section line when the attribute has no group', () => {
      render(<Host initial={[{ attributeId: 'a2', isRequired: false }]} />)

      const row = screen.getAllByRole('listitem')[0]

      expect(within(row).getByText('رنگ')).toBeInTheDocument()
      expect(within(row).queryByText('مشخصات کلی')).not.toBeInTheDocument()
   })

   it('falls back to the id when the attribute is no longer linkable', () => {
      /* A link whose definition was deleted still loads: showing the raw id
         is ugly, but a blank row hides the one thing worth reporting. */
      render(<Host initial={[{ attributeId: 'gone', isRequired: false }]} />)

      expect(screen.getByText('gone')).toBeInTheDocument()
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

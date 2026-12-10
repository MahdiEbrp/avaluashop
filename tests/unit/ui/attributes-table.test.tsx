import {
   AttributeTable,
   type AttributeColumn,
} from '@/app/admin/(dashboard)/attributes/components/table'
import { render, screen, within } from '@testing-library/react'

const attributes: AttributeColumn[] = [
   {
      id: 'a1',
      name: 'اندازهٔ صفحه‌نمایش',
      key: 'screen_size',
      type: 'NUMBER',
      unit: 'اینچ',
      groupName: 'صفحه‌نمایش',
      options: 0,
      products: 12,
      isActive: true,
      isRequired: true,
   },
   {
      id: 'a2',
      name: 'رنگ',
      key: 'color',
      type: 'COLOR',
      unit: null,
      groupName: null,
      options: 6,
      products: 0,
      isActive: false,
      isRequired: false,
   },
]

describe('AttributeTable', () => {
   it('renders the attribute, its key and its group', () => {
      render(<AttributeTable data={attributes} />)

      const table = within(screen.getByRole('table'))

      expect(table.getByText('اندازهٔ صفحه‌نمایش')).toBeInTheDocument()
      expect(table.getByText('screen_size')).toBeInTheDocument()
      expect(table.getByText('صفحه‌نمایش')).toBeInTheDocument()
   })

   it('shows the unit next to a numeric type only', () => {
      render(<AttributeTable data={attributes} />)

      expect(screen.getByText('عدد (اینچ)')).toBeInTheDocument()
   })

   it('renders the option count for select types and a dash otherwise', () => {
      render(<AttributeTable data={attributes} />)

      /* COLOR owns a list; NUMBER does not, and a «۰» there would suggest an
         empty list rather than «not applicable». */
      expect(screen.getByText('۶')).toBeInTheDocument()
      expect(screen.getByText('—')).toBeInTheDocument()
   })

   it('falls back to the text label for a type it does not know', () => {
      /* `type` is a plain string in this row shape, so a row added before the
         label map knew about it must still render something, not «undefined». */
      render(
         <AttributeTable
            data={[
               { ...attributes[0], id: 'a3', type: 'RICH_TEXT' },
            ]}
         />
      )

      expect(screen.getByText('متن (اینچ)')).toBeInTheDocument()
   })

   it('marks an ungrouped attribute as «بدون بخش»', () => {
      render(<AttributeTable data={attributes} />)

      expect(screen.getByText('بدون بخش')).toBeInTheDocument()
   })

   it('shows status and required badges', () => {
      render(<AttributeTable data={attributes} />)

      expect(screen.getByText('فعال')).toBeInTheDocument()
      expect(screen.getByText('بایگانی')).toBeInTheDocument()
      expect(screen.getByText('الزامی')).toBeInTheDocument()
   })

   it('links each row to its edit page', () => {
      render(<AttributeTable data={attributes} />)

      const links = screen.getAllByRole('link', { name: 'ویرایش' })

      expect(links[0]).toHaveAttribute('href', '/admin/attributes/a1')
      expect(links[1]).toHaveAttribute('href', '/admin/attributes/a2')
   })

   it('offers a create action when the catalogue is empty', () => {
      render(<AttributeTable data={[]} />)

      expect(screen.getByText('هنوز ویژگی‌ای تعریف نشده')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'ویژگی جدید' })).toHaveAttribute(
         'href',
         '/admin/attributes/new'
      )
   })

   it('distinguishes an empty search from an empty catalogue', () => {
      render(<AttributeTable data={[]} hasActiveFilters />)

      /* «هیچ ویژگی‌ای تعریف نشده» would be wrong here: they exist, the filter
         just matched none, and the fix is to clear it. */
      expect(
         screen.getByText('ویژگی‌ای با این فیلترها پیدا نشد')
      ).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'پاک کردن فیلترها' })).toHaveAttribute(
         'href',
         '/admin/attributes'
      )
   })
})

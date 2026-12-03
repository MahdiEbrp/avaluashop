import {
   BrandTable,
   type BrandColumn,
} from '@/app/admin/(dashboard)/brands/components/table'
import { render, screen, within } from '@testing-library/react'

const brands: BrandColumn[] = [
   { id: 'b1', title: 'Acme', products: 12 },
   { id: 'b2', title: 'تویوتم', products: 0 },
]

describe('BrandTable', () => {
   it('renders the desktop rows with links to the edit page', () => {
      render(<BrandTable data={brands} />)

      const table = within(screen.getByRole('table'))

      expect(table.getByText('Acme')).toBeInTheDocument()
      expect(table.getByText('تویوتم')).toBeInTheDocument()
      expect(table.getByText('۱۲')).toBeInTheDocument()

      const editLinks = table.getAllByRole('link', { name: 'ویرایش برند' })

      expect(editLinks[0]).toHaveAttribute('href', '/admin/brands/b1')
      expect(editLinks[1]).toHaveAttribute('href', '/admin/brands/b2')
   })

   it('renders the mobile cards with the same edit links', () => {
      render(<BrandTable data={brands} />)

      const list = within(screen.getByRole('list'))

      expect(list.getByText('Acme')).toBeInTheDocument()
      expect(list.getByText('۱۲ محصول')).toBeInTheDocument()

      const links = list.getAllByRole('link', { name: 'ویرایش برند' })

      expect(links[1]).toHaveAttribute('href', '/admin/brands/b2')
   })

   it('shows the fresh-store empty state without filters', () => {
      render(<BrandTable data={[]} />)

      expect(screen.getByText('هنوز برندی ثبت نشده')).toBeInTheDocument()
      expect(
         screen.queryByRole('link', { name: /پاک‌کردن فیلترها/ })
      ).not.toBeInTheDocument()
   })

   it('offers a filter reset when the filters match nothing', () => {
      render(<BrandTable data={[]} hasActiveFilters />)

      expect(screen.getByText('برندی پیدا نشد')).toBeInTheDocument()
      expect(
         screen.getByRole('link', { name: /پاک‌کردن فیلترها/ })
      ).toHaveAttribute('href', '/admin/brands')
   })
})

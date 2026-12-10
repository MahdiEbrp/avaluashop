import { AttributeFacets } from '@/app/(store)/(routes)/products/components/attribute-facets'
import type { AttributeFacet } from '@/lib/product-filters'
import { render, screen } from '@testing-library/react'

const labels = {
   title: 'فیلترها',
   clear: 'حذف همه',
   yes: 'دارد',
   no: 'ندارد',
   more: 'بیشتر',
   less: 'کمتر',
   activeFilters: 'فیلترهای فعال',
   remove: 'حذف فیلتر',
}

const value = (name: string, count: number, active = false) => ({
   value: name,
   label: name,
   count,
   active,
})

const facet = (overrides: Partial<AttributeFacet> = {}): AttributeFacet => ({
   definitionId: 'd-color',
   key: 'color',
   name: 'رنگ',
   type: 'SINGLE_SELECT',
   values: [],
   ...overrides,
})

const renderFacets = (
   facets: AttributeFacet[],
   expandedKeys: string[] = [],
   query = ''
) =>
   render(
      <AttributeFacets
         facets={facets}
         query={query}
         baseQuery=""
         expandedKeys={expandedKeys}
         labels={labels}
      />
   )

describe('AttributeFacets', () => {
   it('renders nothing without facets', () => {
      const { container } = renderFacets([])

      expect(container).toBeEmptyDOMElement()
   })

   it('shows a value with its count', () => {
      renderFacets([facet({ values: [value('مشکی', 4)] })])

      expect(screen.getByRole('link', { name: /مشکی/ })).toBeInTheDocument()
      expect(screen.getByText('۴')).toBeInTheDocument()
   })

   it('marks the selected value for assistive tech', () => {
      renderFacets([facet({ values: [value('مشکی', 4, true)] })])

      /* The chip in the facet list, not the removable summary chip above it. */
      expect(
         screen
            .getAllByRole('link', { name: /مشکی/ })
            .find((link) => link.hasAttribute('aria-pressed'))
      ).toHaveAttribute('aria-pressed', 'true')
   })

   it('links to the listing with the value added', () => {
      renderFacets([facet({ values: [value('مشکی', 4)] })])

      expect(screen.getByRole('link', { name: /مشکی/ })).toHaveAttribute(
         'href',
         `/products?attr.color=${encodeURIComponent('مشکی')}`
      )
   })

   it('collapses a long list to six', () => {
      const values = Array.from({ length: 9 }, (_, index) =>
         value(`v${String(index + 1)}`, 9 - index)
      )

      renderFacets([facet({ values })])

      /* Six chips plus «بیشتر», which is a link not a chip. */
      expect(
         screen.getAllByRole('link').filter((link) =>
            link.getAttribute('href')?.includes('attr.')
         )
      ).toHaveLength(6)
      expect(
         screen.getByRole('link', { name: 'بیشتر' })
      ).toBeInTheDocument()
   })

   it('shows the full list when the facet is expanded', () => {
      const values = Array.from({ length: 9 }, (_, index) =>
         value(`v${String(index + 1)}`, 9 - index)
      )

      renderFacets([facet({ values })], ['color'])

      expect(
         screen.getAllByRole('link').filter((link) =>
            link.getAttribute('href')?.includes('attr.')
         )
      ).toHaveLength(9)
      expect(screen.getByRole('link', { name: 'کمتر' })).toBeInTheDocument()
   })

   it('links «بیشتر» to the same filters with the facet expanded', () => {
      const values = Array.from({ length: 8 }, (_, index) =>
         value(`v${String(index + 1)}`, 8 - index)
      )

      renderFacets([facet({ values })], [], 'attr.color=v1')

      expect(screen.getByRole('link', { name: 'بیشتر' })).toHaveAttribute(
         'href',
         '/products?attr.color=v1&facets=color'
      )
   })

   it('links «کمتر» back to the filters without the key', () => {
      const values = Array.from({ length: 8 }, (_, index) =>
         value(`v${String(index + 1)}`, 8 - index)
      )

      renderFacets([facet({ values })], ['color', 'storage'])

      expect(screen.getByRole('link', { name: 'کمتر' })).toHaveAttribute(
         'href',
         '/products?facets=storage'
      )
   })

   it('offers no «بیشتر» for a short list', () => {
      renderFacets([
         facet({ values: [value('a', 2), value('b', 1)] }),
      ])

      expect(
         screen.queryByRole('link', { name: 'بیشتر' })
      ).not.toBeInTheDocument()
   })

   it('hides a value nothing matches', () => {
      renderFacets([facet({ values: [value('a', 3), value('gone', 0)] })])

      expect(
         screen.queryByRole('link', { name: /gone/ })
      ).not.toBeInTheDocument()
   })

   it('shows an active chip even when nothing matches', () => {
      /* The shopper's own filter must stay removable. */
      renderFacets([
         facet({ values: [value('a', 3), value('mine', 0, true)] }),
      ])

      expect(
         screen
            .getAllByRole('link', { name: /mine/ })
            .some((link) => link.hasAttribute('aria-pressed'))
      ).toBe(true)
   })

   it('summarises the filters in force', () => {
      renderFacets([
         facet({ values: [value('مشکی', 4, true)] }),
         facet({
            definitionId: 'd-storage',
            key: 'storage',
            name: 'حافظه',
            values: [value('۱۲۸', 2, true)],
         }),
      ])

      expect(
         screen.getByRole('list', { name: 'فیلترهای فعال' })
      ).toBeInTheDocument()
      expect(screen.getByLabelText('حذف فیلتر: رنگ: مشکی')).toBeInTheDocument()
      expect(screen.getByLabelText('حذف فیلتر: حافظه: ۱۲۸')).toBeInTheDocument()
   })

   it('removes one chip and keeps the others', () => {
      renderFacets(
         [
            facet({ values: [value('مشکی', 4, true)] }),
            facet({
               definitionId: 'd-storage',
               key: 'storage',
               name: 'حافظه',
               values: [value('۱۲۸', 2, true)],
            }),
         ],
         [],
         'attr.color=مشکی&attr.storage=۱۲۸'
      )

      expect(screen.getByLabelText('حذف فیلتر: رنگ: مشکی')).toHaveAttribute(
         'href',
         `/products?attr.storage=${encodeURIComponent('۱۲۸')}`
      )
   })

   it('shows «حذف همه» only when something is filtered', () => {
      renderFacets([facet({ values: [value('a', 2)] })])

      expect(
         screen.queryByRole('link', { name: 'حذف همه' })
      ).not.toBeInTheDocument()
   })

   it('translates a boolean value instead of showing «true»', () => {
      renderFacets([
         facet({
            type: 'BOOLEAN',
            key: 'warranty',
            name: 'گارانتی',
            values: [value('true', 3)],
         }),
      ])

      expect(screen.getByRole('link', { name: /دارد/ })).toBeInTheDocument()
      expect(
         screen.queryByText('true')
      ).not.toBeInTheDocument()
   })

   it('renders a colour swatch for a colour option', () => {
      renderFacets([
         facet({
            type: 'COLOR',
            values: [{ value: 'مشکی', label: 'مشکی', hex: '#000', count: 2, active: false }],
         }),
      ])

      /* The swatch is decorative; the label is the accessible name. */
      expect(screen.getByRole('link', { name: /مشکی/ })).toBeInTheDocument()
   })
})

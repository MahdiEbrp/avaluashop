import { KpiCard } from '@/components/admin/kpi-card'
import { render, screen } from '@testing-library/react'
import { Package } from 'lucide-react'

const base = {
   icon: Package,
   label: 'محصولات',
   value: '۴۲',
   href: '/admin/products',
   deltaLabel: 'نسبت به دوره قبل',
}

describe('admin KPI card', () => {
   it('renders a positive delta with the trend-up badge', () => {
      render(<KpiCard {...base} deltaPct={12} sub="۳ دارای موجودی" />)

      expect(screen.getByText('+۱۲٪')).toBeInTheDocument()
      expect(screen.getByText('۳ دارای موجودی')).toBeInTheDocument()
      expect(screen.getByRole('link')).toHaveAttribute(
         'href',
         '/admin/products'
      )
   })

   it('renders a negative delta with the trend-down badge', () => {
      render(<KpiCard {...base} deltaPct={-25} />)

      expect(screen.getByText('-۲۵٪')).toBeInTheDocument()
      expect(screen.queryByText('۳ دارای موجودی')).not.toBeInTheDocument()
   })

   it('renders a flat badge for a zero delta', () => {
      render(<KpiCard {...base} deltaPct={0} />)

      expect(screen.getByText('۰٪')).toBeInTheDocument()
   })

   it('hides the trend badge entirely when there is no baseline', () => {
      render(<KpiCard {...base} deltaPct={null} />)

      expect(screen.queryByText('٪')).not.toBeInTheDocument()
   })

   it('exposes the delta tooltip via the badge title', () => {
      render(<KpiCard {...base} deltaPct={5} />)

      expect(screen.getByTitle('نسبت به دوره قبل')).toBeInTheDocument()
   })
})

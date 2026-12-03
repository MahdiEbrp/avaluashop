import { AdminStats } from '@/components/admin/shared/stats'
import { PackageIcon } from 'lucide-react'
import { render, screen } from '@testing-library/react'

describe('AdminStats', () => {
   it('renders values with and without icons and tones', () => {
      const { container } = render(
         <AdminStats
            items={[
               { id: 'a', label: 'بدون آیکون', value: '۱۲' },
               { id: 'b', label: 'پیش‌فرض', value: '۳', tone: 'default', icon: PackageIcon },
               { id: 'c', label: 'موفق', value: 4, tone: 'success', icon: PackageIcon },
               { id: 'd', label: 'هشدار', value: 5, tone: 'warning', icon: PackageIcon },
               { id: 'e', label: 'خطر', value: 6, tone: 'danger', icon: PackageIcon },
            ]}
         />
      )

      expect(screen.getByText('بدون آیکون')).toBeInTheDocument()
      expect(screen.getByText('موفق')).toBeInTheDocument()
      expect(screen.getByText('خطر')).toBeInTheDocument()
      /* Icon chips are decorative; the values must remain the accessible content. */
      expect(container.querySelectorAll('dt')).toHaveLength(5)
   })
})

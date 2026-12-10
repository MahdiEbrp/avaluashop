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

   it('paints semantic tones from the design tokens, not a second palette', () => {
      const { container } = render(
         <AdminStats
            items={[
               { id: 'c', label: 'موفق', value: 4, tone: 'success', icon: PackageIcon },
               { id: 'd', label: 'هشدار', value: 5, tone: 'warning', icon: PackageIcon },
               { id: 'e', label: 'خطر', value: 6, tone: 'danger', icon: PackageIcon },
            ]}
         />
      )

      /* The literal `emerald`/`amber`/`red` scales were a second palette: the
         same «warning» was three different ambers across the admin, and none
         of them followed a change to `--tone-warning`. */
      for (const tone of ['success', 'warning', 'danger']) {
         expect(container.querySelector(`.text-tone-${tone}-text`)).not.toBeNull()
         expect(container.querySelector(String.raw`.bg-tone-${tone}\/12`)).not.toBeNull()
      }

      expect(container.innerHTML).not.toMatch(/emerald|amber|text-red-/)
   })
})

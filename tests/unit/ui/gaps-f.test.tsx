import { SortBy as AdminSortBy } from '@/app/admin/(dashboard)/orders/components/options'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { last } from '../support/assert'
import { routerMock } from '../support/navigation'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return {
      ...actual,
      ...navigation,
      usePathname: () => '/admin/orders',
      useSearchParams: () => new URLSearchParams('sort=featured'),
   }
})

const user = () => userEvent.setup({ pointerEventsCheck: 0 })

beforeEach(() => routerMock.replace.mockClear())

describe('admin order sort filter', () => {
   it('clears the sort when the active value is picked again', async () => {
      render(<AdminSortBy initialData="newest" />)

      await user().click(screen.getByRole('combobox'))
      const findAllByTextResult = await screen.findAllByText('جدیدترین سفارش')
      await user().click(last(findAllByTextResult))

      await waitFor(() => {
         expect(routerMock.replace).toHaveBeenCalledWith('/admin/orders', {
            scroll: false,
         })
      })
   })

   it('falls back to featured without an initial value', async () => {
      render(<AdminSortBy initialData={undefined} />)

      await user().click(screen.getByRole('combobox'))
      const findAllByTextResult2 = await screen.findAllByText('بیشترین مبلغ')
      await user().click(last(findAllByTextResult2))

      await waitFor(() => {
         expect(routerMock.replace).toHaveBeenCalled()
      })
   })
})

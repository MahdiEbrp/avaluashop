/**
 * The search card on `/admin/users`.
 *
 * Its one job is to turn a typed value into one URL parameter, and the two ways
 * that goes wrong are both about the rest of the query string: dropping `page`
 * (so a search never lands on page 4 of a different result set) and keeping a
 * filter the operator just cleared.
 */
import { UsersFilters } from '@/app/admin/(dashboard)/users/components/filters'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { routerMock, useSearchParams } from '../support/navigation'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   return { ...actual, ...(await import('../support/navigation')) }
})

/** The module double returns an empty query by default; each test sets its own. */
const withQuery = (query: Record<string, string>) =>
   useSearchParams.mockReturnValue(new URLSearchParams(query))

beforeEach(() => {
   routerMock.push.mockClear()
})

describe('the filter card', () => {
   it('pushes the trimmed search and drops the page number', async () => {
      /* Page 4 of the old result set is meaningless for a new search. */
      withQuery({ page: '4', q: 'ada' })
      const user = userEvent.setup()
      render(<UsersFilters />)

      fireEvent.change(screen.getByRole('textbox'), {
         target: { value: '  reza  ' },
      })
      await user.click(screen.getByRole('button', { name: 'اعمال فیلترها' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/users?q=reza')
   })

   it('clears the search and the page together', async () => {
      withQuery({ q: 'ada', page: '2' })
      const user = userEvent.setup()
      render(<UsersFilters />)

      await user.click(screen.getByRole('button', { name: 'پاک‌کردن فیلترها' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/users')
   })

   it('counts an active filter only when the URL has one', async () => {
      /* A whitespace-only search is not a filter: counting it would show the
         «one filter applied» badge for a blank field. The card is collapsed
         until something is active, so the assertion is on the trigger. */
      withQuery({})
      const user = userEvent.setup()
      render(<UsersFilters />)

      const trigger = screen.getByRole('button', { name: 'فیلتر کاربران' })
      expect(trigger).toHaveAttribute('data-state', 'closed')

      await user.click(trigger)

      expect(trigger).toHaveAttribute('data-state', 'open')
      /* Still no active filter: opening the card is not applying one. */
      fireEvent.change(screen.getByRole('textbox'), {
         target: { value: ' '.repeat(3) },
      })
      expect(trigger).toHaveAttribute('data-state', 'open')
   })

   it('starts from the value already in the URL', () => {
      /* A back button to the filtered URL must show the same filter the results
         were built from. */
      withQuery({ q: 'ada' })

      render(<UsersFilters />)

      expect(screen.getByRole('textbox')).toHaveValue('ada')
   })
})

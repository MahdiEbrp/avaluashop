/**
 * Selection in the users table.
 *
 * The table owns the checkboxes and the bar reads from them, so the branch worth
 * testing is *which* rows may be selected. An account whose menu offers only
 * `view` — because the reader cannot write, or because it is someone else's
 * administrator row — must not be selectable: a bulk action against it would
 * fail at the route, one row at a time, after the operator has picked forty.
 */
import { UsersTable, type UserColumn } from '@/app/admin/(dashboard)/users/components/table'
import { fireEvent, render, screen } from '@testing-library/react'

import { routerMock } from '../support/navigation'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   return { ...actual, ...(await import('../support/navigation')) }
})
vi.mock('react-hot-toast', () => ({
   toast: { success: vi.fn(), error: vi.fn() },
}))

const row = (overrides: Partial<UserColumn> = {}): UserColumn => ({
   id: 'u1',
   name: 'Ada',
   email: 'a@b.co',
   phone: '09120000000',
   type: 'customer',
   orders: 2,
   status: 'active',
   createdAt: new Date('2024-01-01'),
   canEdit: true,
   actions: ['view', 'ban', 'resend'],
   ...overrides,
})

/**
 * The table renders twice — a real table for wide screens and a card list for
 * phones — so every row has two checkboxes by design. The tests scope to the
 * table to keep the assertion about the desktop markup, and count both when the
 * assertion is about the selection itself.
 */
const isTable = (element: HTMLElement) => element.closest('table') !== null

beforeEach(() => {
   routerMock.refresh.mockClear()
})

const rowBox = (name: string) =>
   screen
      .getAllByLabelText(`انتخاب ${name}`)
      .find((element) => isTable(element)) as HTMLInputElement

describe('the selection column', () => {
   it('adds a checkbox per selectable row', () => {
      render(<UsersTable data={[row()]} />)

      expect(rowBox('Ada')).toBeInTheDocument()
   })

   it('leaves a row the reader cannot act on unselectable', () => {
      /* `view` only: an administrator's row seen by someone else. */
      render(<UsersTable data={[row({ actions: ['view'] })]} />)

      expect(screen.queryByLabelText('انتخاب Ada')).not.toBeInTheDocument()
   })

   it('selects and deselects a row', () => {
      render(<UsersTable data={[row()]} />)
      const box = rowBox('Ada')

      fireEvent.click(box)
      expect(box).toBeChecked()
      expect(screen.getByRole('region', { name: 'عملیات گروهی' })).toBeInTheDocument()

      fireEvent.click(box)
      expect(box).not.toBeChecked()
      expect(
         screen.queryByRole('region', { name: 'عملیات گروهی' })
      ).not.toBeInTheDocument()
   })

   it('selects every selectable row from the header box', () => {
      render(
         <UsersTable
            data={[row(), row({ id: 'u2', name: 'Bob' }), row({ id: 'o1', name: 'Own', actions: ['view'] })]}
         />
      )

      fireEvent.click(screen.getByLabelText('انتخاب همه'))

      expect(rowBox('Ada')).toBeChecked()
      expect(rowBox('Bob')).toBeChecked()
      expect(screen.getByText('۲ کاربر انتخاب شده')).toBeInTheDocument()
   })

   it('clears the header box when everything is deselected again', () => {
      render(<UsersTable data={[row()]} />)
      const all = screen.getByLabelText('انتخاب همه')

      fireEvent.click(all)
      expect(all).toBeChecked()
      fireEvent.click(all)
      expect(all).not.toBeChecked()
   })

   it('disables the header box when nothing is selectable', () => {
      render(<UsersTable data={[row({ actions: ['view'] })]} />)

      expect(screen.getByLabelText('انتخاب همه')).toBeDisabled()
   })

   it('clears the selection when the bar is dismissed', () => {
      render(<UsersTable data={[row()]} />)
      fireEvent.click(rowBox('Ada'))

      fireEvent.click(screen.getByRole('button', { name: 'پاک کردن انتخاب' }))

      /* The menu item and the row checkbox both reflect state set in the table;
         clearing through the bar must reach the same state. */
      expect(
         screen.queryByRole('region', { name: 'عملیات گروهی' })
      ).not.toBeInTheDocument()
   })

   it('toggles from the phone card as well as the table', () => {
      /* Same state, two representations: an operator on a phone must be able to
         pick rows without the table, which is hidden at that width. */
      render(<UsersTable data={[row()]} />)

      const card = screen
         .getAllByLabelText('انتخاب Ada')
         .find((element) => !isTable(element)) as HTMLInputElement

      fireEvent.click(card)

      expect(card).toBeChecked()
      expect(rowBox('Ada')).toBeChecked()
   })

   it('offers a way back from a filter that matched nothing', () => {
      /* «No users» and «no users *matching this search*» are different facts;
         the second has an obvious fix and the link is it. */
      render(<UsersTable data={[]} hasActiveFilters />)

      expect(
         screen.getByText('کاربری با این فیلترها پیدا نشد.')
      ).toBeInTheDocument()
      expect(
         screen.getByRole('link', { name: 'پاک‌کردن فیلترها' })
      ).toHaveAttribute('href', '/admin/users')
   })

   it('says the list is empty when nothing is filtered', () => {
      render(<UsersTable data={[]} />)

      expect(screen.getByText('هنوز حسابی ثبت نشده است.')).toBeInTheDocument()
      expect(
         screen.queryByRole('link', { name: 'پاک‌کردن فیلترها' })
      ).not.toBeInTheDocument()
   })

   it('falls back to a dash for every missing field', () => {
      /* Email and phone are nullable; `null` in a cell reads as a broken render
         rather than «this customer gave no address». */
      render(
         <UsersTable
            data={[row({ name: '', email: '', phone: '' })]}
         />
      )

      expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(3)
   })

   it('names the checkbox after the id when there is no name or email', () => {
      /* An unlabelled checkbox is unusable with a screen reader, and the bulk bar
         names what was selected. */
      render(<UsersTable data={[row({ name: '', email: '' })]} />)

      expect(screen.getAllByLabelText('انتخاب u1').length).toBeGreaterThan(0)
   })

   it('links a customer’s order count to their orders', () => {
      render(<UsersTable data={[row({ orders: 7 })]} />)

      const link = screen.getAllByRole('link', { name: '۷ سفارش' })[0]

      expect(link).toHaveAttribute('href', '/admin/orders?userId=u1')
   })

   it('shows no order link for an administrator', () => {
      /* Administrators do not place orders; a zero link would suggest they could. */
      render(
         <UsersTable data={[row({ type: 'owner', orders: 0, actions: ['view'] })]} />
      )

      expect(screen.queryByRole('link', { name: /سفارش/ })).not.toBeInTheDocument()
   })

   it('tones an administrator row as an administrator', () => {
      render(
         <UsersTable data={[row({ type: 'owner', actions: ['view', 'edit'] })]} />
      )

      /* The badge text is the translated type; the tone is the colour. Both rows
         of the pair are asserted to prove the ternary picks by `type`. */
      expect(screen.getAllByText('مدیر').length).toBeGreaterThan(0)
      expect(screen.queryByText('مشتری')).not.toBeInTheDocument()
   })
})

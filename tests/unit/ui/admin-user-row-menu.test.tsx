/**
 * The row menu shows only what the reader may do.
 *
 * "Hide, do not disable" is the whole design. A disabled item tells the
 * operator that something exists and that they are not trusted with it, which
 * is both unhelpful and a small information leak — a sales role learning that
 * an "erase account" action exists is not necessary knowledge. So the server
 * decides `actions` and this component renders the list it was handed, with no
 * logic of its own about roles.
 *
 * The tests below therefore do not test permissions; they test that the menu
 * does not invent items. Permission itself is covered by the route tests.
 */
import { UserRowMenu } from '@/app/admin/(dashboard)/users/components/row-menu'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'


vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})

/**
 * Radix renders a `DropdownMenuItem` as `role="menuitem"` even when `asChild`
 * wraps a link, so the anchor has to be found through the item rather than by
 * role. Returns the `href`, which is the part worth asserting.
 */
const menuHref = async (name: RegExp) => {
   const item = await screen.findByRole('menuitem', { name })
   const anchor = item.tagName === 'A' ? item : item.querySelector('a')
   return anchor?.getAttribute('href')
}

const open = async (ui: React.ReactElement) => {
   const user = userEvent.setup()
   render(ui)
   await user.click(screen.getByRole('button', { name: /اقدام‌های این کاربر/ }))
   return user
}

describe('user row menu', () => {
   it('renders nothing at all when there is no action to take', () => {
      const { container } = render(
         <UserRowMenu id="u1" type="customer" isBanned={false} actions={[]} />
      )

      expect(container).toBeEmptyDOMElement()
   })

   it('offers a read-only viewer only "view"', async () => {
      await open(
         <UserRowMenu id="u1" type="customer" isBanned={false} actions={['view']} />
      )

      expect(await screen.findByText('مشاهدهٔ پرونده')).toBeInTheDocument()
      expect(screen.queryByText('مسدود کردن')).not.toBeInTheDocument()
      expect(screen.queryByText('حذف کامل حساب')).not.toBeInTheDocument()
   })

   it('offers ban on an active customer and unban on a banned one', async () => {
      const { unmount } = render(
         <UserRowMenu
            id="u1"
            type="customer"
            isBanned={false}
            actions={['view', 'ban']}
         />
      )
      const user = userEvent.setup()
      await user.click(screen.getByRole('button', { name: /اقدام‌های این کاربر/ }))
      expect(await screen.findByText('مسدود کردن')).toBeInTheDocument()
      expect(screen.queryByText('رفع مسدودی')).not.toBeInTheDocument()
      unmount()

      render(
         <UserRowMenu
            id="u2"
            type="customer"
            isBanned
            actions={['view', 'unban']}
         />
      )
      await user.click(screen.getByRole('button', { name: /اقدام‌های این کاربر/ }))
      expect(await screen.findByText('رفع مسدودی')).toBeInTheDocument()
   })

   it('points a customer row and an administrator row at their own pages', async () => {
      /* Two different detail routes: customers keep `/admin/users/<id>`, and
         administrators have had `/admin/users/owners/<id>` since before the
         merge. Sending an administrator to the customer page is a 404. */
      const { unmount } = render(
         <UserRowMenu id="u1" type="customer" isBanned={false} actions={['view']} />
      )
      const user = userEvent.setup()
      await user.click(screen.getByRole('button', { name: /اقدام‌های این کاربر/ }))
      expect(await menuHref(/مشاهده/)).toBe('/admin/users/u1')
      unmount()

      render(
         <UserRowMenu id="o1" type="owner" isBanned={false} actions={['view']} />
      )
      await user.click(screen.getByRole('button', { name: /اقدام‌های این کاربر/ }))
      expect(await menuHref(/مشاهده/)).toBe('/admin/users/owners/o1')
   })

   it('sends the erase intent to the detail page rather than deleting from the list', async () => {
      /* The list has no row state to reload and no confirmation dialog worth
         building twice; the detail page owns the destructive flow. */
      await open(
         <UserRowMenu
            id="u1"
            type="customer"
            isBanned={false}
            actions={['view', 'erase']}
         />
      )

      expect(await menuHref(/حذف کامل/)).toBe(
         '/admin/users/u1?tab=access&intent=erase'
      )
   })

   it('does not paint unban red the way it paints ban', async () => {
      /* Both branches of the `className` ternary: only lifting a ban is safe,
         and only the risky one is coloured. Painting `unban` red would train the
         eye to dismiss the colour on the row that matters. */
      await open(
         <UserRowMenu
            id="u1"
            type="customer"
            isBanned
            actions={['view', 'unban', 'resend']}
         />
      )

      const unban = await screen.findByRole('menuitem', { name: /رفع مسدودی/ })
      expect(unban).not.toHaveClass('text-destructive')
   })

   it('offers the access tab on your own administrator row', async () => {
      /* `edit` is on the row only when the operator is looking at themselves;
         it opens the access tab, which is where roles are changed. */
      await open(
         <UserRowMenu
            id="o1"
            type="owner"
            isBanned={false}
            actions={['view', 'edit']}
         />
      )

      expect(await menuHref(/ویرایش دسترسی/)).toBe(
         '/admin/users/owners/o1?tab=access'
      )
   })

   it('renders without a view entry when `view` was not offered', async () => {
      /* The page always adds `view`, but the component must not assume it: a
         caller that passes only `ban` gets a menu with only that. An `undefined`
         render inside the dropdown is how a missing guard shows up. */
      await open(
         <UserRowMenu id="u1" type="customer" isBanned={false} actions={['ban']} />
      )

      expect(await screen.findByText('مسدود کردن')).toBeInTheDocument()
      expect(screen.queryByText('مشاهدهٔ پرونده')).not.toBeInTheDocument()
   })
})

import { NewUserButton } from '@/app/admin/(dashboard)/users/components/new-user-button'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})

const open = async (canCreateAdmin: boolean) => {
   const user = userEvent.setup()
   render(<NewUserButton canCreateAdmin={canCreateAdmin} />)
   await user.click(screen.getByRole('button', { name: /کاربر جدید/ }))
   return user
}

describe('new user button', () => {
   it('offers the customer form to anyone who may write', async () => {
      await open(false)

      expect(await screen.findByRole('menuitem', { name: /مشتری/ })).toBeInTheDocument()
   })

   it('hides the administrator invitation when the reader cannot send one', async () => {
      /* Not disabled: an operator without the rank should not learn that the
         option exists. */
      await open(false)

      expect(await screen.findByRole('menuitem', { name: /مشتری/ })).toBeInTheDocument()
      expect(screen.queryByRole('menuitem', { name: /مدیر/ })).not.toBeInTheDocument()
   })

   it('routes a customer to the form and an administrator to the invitation', async () => {
      await open(true)

      expect(await screen.findByRole('menuitem', { name: /مشتری/ })).toHaveAttribute(
         'href',
         '/admin/users/new'
      )
      expect(screen.getByRole('menuitem', { name: /مدیر/ })).toHaveAttribute(
         'href',
         '/admin/users/owners/new'
      )
   })
})

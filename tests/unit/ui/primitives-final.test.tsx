import { MainNav } from '@/components/admin/main-nav'
import {
   Dialog,
   DialogContent,
   DialogFooter,
   DialogHeader,
   DialogTitle,
} from '@/components/admin/ui/dialog'
import {
   Select,
   SelectContent,
   SelectGroup,
   SelectItem,
   SelectLabel,
   SelectTrigger,
   SelectValue,
} from '@/components/admin/ui/select'
import {
   Table,
   TableCaption,
   TableCell,
   TableFooter,
   TableRow,
} from '@/components/admin/ui/table'
import { CommandMenu } from '@/components/composites/command'
import { UserNav } from '@/components/native/nav/user'
import { ThemeProvider } from '@/providers/theme-provider'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { routerMock } from '../support/navigation'

const themeMock = { resolvedTheme: 'light', setTheme: vi.fn() }

vi.mock('next-themes', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next-themes')>()

   return { ...actual, useTheme: () => themeMock }
})

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation, usePathname: () => '/admin/productos' }
})

const user = () => userEvent.setup({ pointerEventsCheck: 0 })

describe('admin dialog and table chrome', () => {
   it('renders the footer', () => {
      render(
         <Dialog open>
            <DialogContent>
               <DialogHeader>
                  <DialogTitle>Title</DialogTitle>
               </DialogHeader>
               <DialogFooter>Footer</DialogFooter>
            </DialogContent>
         </Dialog>
      )

      expect(screen.getByText('Footer')).toBeInTheDocument()
   })

   it('renders a footer and caption', () => {
      render(
         <Table>
            <TableCaption>Caption</TableCaption>
            <TableFooter>
               <TableRow>
                  <TableCell>Total</TableCell>
               </TableRow>
            </TableFooter>
         </Table>
      )

      expect(screen.getByText('Caption')).toBeInTheDocument()
      expect(screen.getByText('Total')).toBeInTheDocument()
   })
})

describe('admin select with a label', () => {
   it('renders the group label', async () => {
      render(
         <Select defaultValue="a">
            <SelectTrigger>
               <SelectValue placeholder="Pick" />
            </SelectTrigger>
            <SelectContent>
               <SelectGroup>
                  <SelectLabel>Group</SelectLabel>
                  <SelectItem value="a">Alpha</SelectItem>
               </SelectGroup>
            </SelectContent>
         </Select>
      )

      await user().click(screen.getByRole('combobox'))

      expect(await screen.findByText('Group')).toBeInTheDocument()
   })
})

describe('command menu secondary actions', () => {
   it('navigates to a config link', async () => {
      render(<CommandMenu />)

      fireEvent.keyDown(document, { key: 'k', metaKey: true })
      await user().click(await screen.findByText('درباره آوالونا شاپ'))

      expect(routerMock.push).toHaveBeenCalledWith('/about')
   })

   it('navigates to the FAQ page from the search button', async () => {
      render(<CommandMenu />)

      await user().click(
         screen.getByRole('button', { name: /جستجو در فروشگاه/i })
      )
      await user().click(await screen.findByText('سوالات متداول'))

      expect(routerMock.push).toHaveBeenCalledWith('/faq')
   })

   /* The storefront palette no longer carries theme actions; those live in the
      admin navbar and are covered by the theme-toggle suites. */
})

describe('admin main nav active state', () => {
   it('marks the current section', () => {
      render(<MainNav />, {})

      /* pathname is /admin/productos, so no route matches exactly. */
      expect(screen.getByRole('link', { name: 'محصولات' }).className).toContain(
         'font-light'
      )
   })
})

describe('theme provider', () => {
   it('wraps children', () => {
      render(
         <ThemeProvider attribute="class" defaultTheme="light">
            <p>themed</p>
         </ThemeProvider>
      )

      expect(screen.getByText('themed')).toBeInTheDocument()
   })
})

describe('storefront user nav items', () => {
   it('links to the profile sections', async () => {
      render(<UserNav />)

      await user().click(screen.getByRole('button'))

      await waitFor(() => {
         expect(screen.getAllByRole('menuitem').length).toBeGreaterThan(2)
      })
      expect(screen.getAllByText('سفارش‌های من').length).toBeGreaterThan(0)
   })
})

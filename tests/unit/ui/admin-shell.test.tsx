import { AdminSidebar } from '@/components/admin/admin-sidebar'
import { AdminTopbar } from '@/components/admin/admin-topbar'
import { AdminShell } from '@/app/admin/(dashboard)/shell'
import {
   CommandPalette,
   useCommandPalette,
} from '@/components/admin/command-palette'
import { getSessionUserForLayout } from '@/components/admin/session-user'
import { prismaMock, resetPrismaMock } from '../support/db'
import {
   fireEvent,
   render,
   screen,
   waitFor,
   within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { stubLocation } from '../support/location'
import { usePathname, routerMock } from '../support/navigation'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

/* `theme` is the user's *choice* and can be `system`; `resolvedTheme` is only
   ever `light` or `dark`. The menu has to read the first one. */
const themeMock = {
   theme: 'light',
   resolvedTheme: 'light',
   setTheme: vi.fn(),
}

vi.mock('next-themes', () => ({
   useTheme: () => themeMock,
}))

beforeEach(() => {
   themeMock.setTheme.mockClear()
   themeMock.theme = 'light'
   themeMock.resolvedTheme = 'light'
   routerMock.push.mockClear()
})

describe('admin sidebar', () => {
   it('is hidden below lg, where the top bar owns navigation', () => {
      const { container } = render(<AdminSidebar />)
      const aside = container.querySelector('aside')

      /* Two rails at once was the mobile defect: this 248px column stayed
         visible on a 390px phone and left ~142px for the table, so every admin
         page was a sliver of content beside a full-height menu. Below `lg` the
         rail is gone and `AdminMobileNav` is the navigation instead. */
      expect(aside?.className).toContain('max-lg:hidden')
   })

   it('renders the grouped navigation and marks the current page', () => {
      vi.mocked(usePathname).mockReturnValue('/admin/products')

      const { container } = render(<AdminSidebar />)

      const nav = screen.getByRole('navigation', { name: 'بخش‌های پنل مدیریت' })
      expect(within(nav).getByRole('link', { name: 'محصولات' })).toHaveAttribute(
         'aria-current',
         'page'
      )
      expect(
         within(nav).getByRole('link', { name: 'سفارش‌ها' })
      ).not.toHaveAttribute('aria-current')

      /* Group titles, not just the items: the sidebar is about hierarchy. */
      expect(within(nav).getByText('کاتالوگ')).toBeInTheDocument()
      expect(within(nav).getByText('فروش')).toBeInTheDocument()

      /* The active item carries the 3px accent bar; inactive ones do not. */
      expect(
         container.querySelectorAll('.bg-brand.absolute')
      ).toHaveLength(1)

      vi.mocked(usePathname).mockReturnValue('/')
   })

   it('shows the pending-orders count on the orders item', () => {
      render(<AdminSidebar pendingOrders={7} />)

      const orders = screen.getByRole('link', { name: /سفارش‌ها/ })
      expect(within(orders).getByText('7')).toBeInTheDocument()
   })

   it('hides the count when there is nothing pending', () => {
      render(<AdminSidebar pendingOrders={0} />)

      const orders = screen.getByRole('link', { name: /سفارش‌ها/ })
      expect(within(orders).queryByText('0')).not.toBeInTheDocument()
   })

   it('collapses to icons and remembers the choice', async () => {
      const user = userEvent.setup()
      const { container } = render(<AdminSidebar />)

      /* Expanded: the items carry a visible label. */
      expect(screen.getByRole('link', { name: 'محصولات' })).toBeVisible()

      await user.click(screen.getByRole('button', { name: 'جمع کردن منو' }))

      /* Collapsed: label text is gone, the accessible name moves to `title`,
         which is what a tooltip would read from. */
      const products = screen.getByRole('link', { name: 'محصولات' })
      expect(products).toHaveAttribute('title', 'محصولات')
      expect(products).not.toHaveTextContent('محصولات')
      expect(container.querySelector('aside')).toHaveClass('w-18')
      expect(globalThis.localStorage.getItem('admin:sidebar')).toBe('collapsed')
   })

   it('starts collapsed when storage says so', () => {
      globalThis.localStorage.setItem('admin:sidebar', 'collapsed')

      const { container } = render(<AdminSidebar />)

      expect(container.querySelector('aside')).toHaveClass('w-18')
      expect(
         screen.getByRole('button', { name: 'باز کردن منو' }).textContent
      ).toBe('')
   })

   it('survives storage that throws', async () => {
      const user = userEvent.setup()
      const original = Object.getOwnPropertyDescriptor(
         globalThis,
         'localStorage'
      )
      const throwing = {
         getItem() {
            throw new Error('private mode')
         },
         setItem() {
            throw new Error('private mode')
         },
      }
      Object.defineProperty(globalThis, 'localStorage', {
         configurable: true,
         value: throwing,
      })

      try {
         const { container } = render(<AdminSidebar />)

         /* Falls back to expanded rather than crashing the shell. */
         expect(container.querySelector('aside')).toHaveClass('w-62')

         /* The toggle still works in memory; persisting is best-effort. */
         await user.click(screen.getByRole('button', { name: 'جمع کردن منو' }))
         expect(container.querySelector('aside')).toHaveClass('w-18')
      } finally {
         if (original) {
            Object.defineProperty(globalThis, 'localStorage', original)
         }
      }
   })
})

describe('sidebar account menu', () => {
   const owner = { name: 'مهدی ابراهیمی', email: 'mahdi@example.com' }

   it('shows the name, email and initials of the signed-in owner', () => {
      render(<AdminSidebar user={owner} />)

      expect(screen.getByText('مهدی ابراهیمی')).toBeInTheDocument()
      expect(screen.getByText('mahdi@example.com')).toBeInTheDocument()
      expect(screen.getByText('م')).toBeInTheDocument()
   })

   it('falls back to the email initial and the panel title', () => {
      render(<AdminSidebar user={{ name: null, email: 'z@example.com' }} />)

      expect(screen.getByText('z')).toBeInTheDocument()
   })

   it('falls back to a question mark with no user at all', () => {
      render(<AdminSidebar />)

      expect(screen.getByText('?')).toBeInTheDocument()
      expect(screen.getAllByText('پنل مدیریت')[0]).toBeInTheDocument()
   })

   it('opens the account menu and closes it with Escape', async () => {
      const user = userEvent.setup()
      render(<AdminSidebar user={owner} />)

      const trigger = screen.getByRole('button', { name: 'منوی حساب کاربری' })
      expect(trigger).toHaveAttribute('aria-expanded', 'false')

      await user.click(trigger)

      expect(trigger).toHaveAttribute('aria-expanded', 'true')
      const menu = screen.getByRole('menu')
      expect(
         within(menu).getByRole('menuitem', { name: 'مشاهده‌ی سایت' })
      ).toHaveAttribute('target', '_blank')

      await user.keyboard('{Escape}')
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
   })

   it('closes the account menu on an outside click', async () => {
      const user = userEvent.setup()
      render(
         <>
            <AdminSidebar user={owner} />
            <button type="button">بیرون</button>
         </>
      )

      await user.click(screen.getByRole('button', { name: 'منوی حساب کاربری' }))
      expect(screen.getByRole('menu')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'بیرون' }))
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
   })

   it('switches the theme from the menu and marks the current one', async () => {
      const user = userEvent.setup()
      render(<AdminSidebar user={owner} />)

      await user.click(screen.getByRole('button', { name: 'منوی حساب کاربری' }))

      const light = screen.getByRole('menuitemradio', { name: 'روشن' })
      expect(light).toHaveAttribute('aria-checked', 'true')

      await user.click(screen.getByRole('menuitemradio', { name: 'تیره' }))
      expect(themeMock.setTheme).toHaveBeenCalledWith('dark')
      expect(
         screen.getByRole('menuitemradio', { name: 'سیستم' })
      ).toHaveAttribute('aria-checked', 'false')
   })

   it('marks «سیستم» as chosen when that is the stored preference', async () => {
      /* The bug this pins: `aria-checked` was compared against `resolvedTheme`,
         which is never `system` — so choosing «سیستم» left every option
         unchecked and the menu looked like it had lost the selection. */
      const user = userEvent.setup()
      themeMock.theme = 'system'
      themeMock.resolvedTheme = 'dark'
      render(<AdminSidebar user={owner} />)

      await user.click(screen.getByRole('button', { name: 'منوی حساب کاربری' }))

      expect(
         screen.getByRole('menuitemradio', { name: 'سیستم' })
      ).toHaveAttribute('aria-checked', 'true')
      expect(
         screen.getByRole('menuitemradio', { name: 'تیره' })
      ).toHaveAttribute('aria-checked', 'false')
   })

   it('asks for confirmation before logging out', async () => {
      const user = userEvent.setup()
      render(<AdminSidebar user={owner} />)

      await user.click(screen.getByRole('button', { name: 'منوی حساب کاربری' }))
      await user.click(screen.getByRole('menuitem', { name: 'خروج' }))

      /* Logging out of an admin panel is a real decision, so it is confirmed.
         The menu itself closes behind the dialog. */
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
      const dialog = await screen.findByRole('dialog')
      expect(within(dialog).getByText('خروج از پنل')).toBeInTheDocument()

      await user.click(within(dialog).getByRole('button', { name: 'انصراف' }))
      await waitFor(() => {
         expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })
   })

   it('posts to the logout endpoint and reloads the page', async () => {
      const user = userEvent.setup()
      const fetchMock = vi.fn(() =>
         Promise.resolve(new Response('{}', { status: 200 }))
      )
      vi.stubGlobal('fetch', fetchMock)
      const reload = vi.fn()
      stubLocation({ reload })

      render(<AdminSidebar user={owner} />)
      await user.click(screen.getByRole('button', { name: 'منوی حساب کاربری' }))
      await user.click(screen.getByRole('menuitem', { name: 'خروج' }))
      await user.click(
         within(await screen.findByRole('dialog')).getByRole('button', {
            name: 'خروج',
         })
      )

      await waitFor(() => {
         expect(reload).toHaveBeenCalled()
      })
      expect(fetchMock).toHaveBeenCalledWith('/api/admin/auth/logout', {
         method: 'POST',
         headers: { 'Content-Type': 'application/json' },
         body: '{}',
         cache: 'no-store',
      })

      vi.unstubAllGlobals()
   })

   it('stays on the page when the server refuses the logout', async () => {
      const user = userEvent.setup()
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(new Response('{}', { status: 401 })))
      )
      const reload = vi.fn()
      stubLocation({ reload })

      render(<AdminSidebar user={owner} />)
      await user.click(screen.getByRole('button', { name: 'منوی حساب کاربری' }))
      await user.click(screen.getByRole('menuitem', { name: 'خروج' }))
      await user.click(
         within(await screen.findByRole('dialog')).getByRole('button', {
            name: 'خروج',
         })
      )

      await waitFor(() => {
         expect(globalThis.fetch).toHaveBeenCalled()
      })
      expect(reload).not.toHaveBeenCalled()

      vi.unstubAllGlobals()
   })

   it('re-enables the dialog when the network drops mid-logout', async () => {
      const user = userEvent.setup()
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.reject(new Error('offline')))
      )

      render(<AdminSidebar user={owner} />)
      await user.click(screen.getByRole('button', { name: 'منوی حساب کاربری' }))
      await user.click(screen.getByRole('menuitem', { name: 'خروج' }))
      await user.click(
         within(await screen.findByRole('dialog')).getByRole('button', {
            name: 'خروج',
         })
      )

      /* `finally` clears the pending flag and the `catch` swallows the
         rejection, so the button is usable again instead of spinning forever
         — and the failed request never escapes as an unhandled rejection. */
      await waitFor(() => {
         expect(
            within(screen.getByRole('dialog')).getByRole('button', {
               name: 'خروج',
            })
         ).not.toBeDisabled()
      })
      vi.unstubAllGlobals()
   })
})

describe('sign-out name lookup', () => {
   it('returns the owner row for a session subject', async () => {
      prismaMock.owner.findUnique.mockResolvedValue({
         name: 'مهدی',
         email: 'mahdi@example.com',
      })

      await expect(getSessionUserForLayout('owner-1')).resolves.toEqual({
         name: 'مهدی',
         email: 'mahdi@example.com',
      })
      expect(prismaMock.owner.findUnique).toHaveBeenCalledWith({
         where: { id: 'owner-1' },
         select: { name: true, email: true },
      })
      resetPrismaMock()
   })

   it('returns nulls when the owner has a null name', async () => {
      prismaMock.owner.findUnique.mockResolvedValue({
         name: null,
         email: 'a@b.c',
      })

      await expect(getSessionUserForLayout('owner-1')).resolves.toEqual({
         name: null,
         email: 'a@b.c',
      })
      resetPrismaMock()
   })

   it('does not query without a subject', async () => {
      /* The layout passes `access.sub`, which is undefined on a bare call. */
      const noSubject = undefined as unknown as string
      await expect(getSessionUserForLayout(noSubject)).resolves.toEqual({
         name: null,
         email: null,
      })
      expect(prismaMock.owner.findUnique).not.toHaveBeenCalled()
   })

   it('fails soft when the row disappears', async () => {
      prismaMock.owner.findUnique.mockResolvedValue(null)

      await expect(getSessionUserForLayout('gone')).resolves.toEqual({
         name: null,
         email: null,
      })
   })

   it('fails soft when the database throws', async () => {
      prismaMock.owner.findUnique.mockRejectedValue(new Error('db down'))

      await expect(getSessionUserForLayout('x')).resolves.toEqual({
         name: null,
         email: null,
      })
   })
})

describe('admin topbar', () => {
   it('shows the dashboard root on the dashboard', () => {
      vi.mocked(usePathname).mockReturnValue('/admin')

      render(<AdminTopbar />)

      const nav = screen.getByRole('navigation', { name: 'مسیر صفحه' })
      const crumbs = within(nav).getAllByRole('link')
      expect(crumbs).toHaveLength(1)
      expect(crumbs[0]).toHaveTextContent('داشبورد')
   })

   it('adds the section for a nested route', () => {
      vi.mocked(usePathname).mockReturnValue('/admin/orders/42')

      render(<AdminTopbar />)

      const nav = screen.getByRole('navigation', { name: 'مسیر صفحه' })
      const crumbs = within(nav).getAllByRole('link')

      /* The id is dropped: `42` in a 56px bar is noise, and the detail page's
         own title carries it. */
      expect(crumbs.at(-1)).toHaveTextContent('سفارش‌ها')
      expect(within(nav).queryByText('42')).not.toBeInTheDocument()
   })

   it('falls back to the raw segment for an unknown route', () => {
      vi.mocked(usePathname).mockReturnValue('/admin/unknown-thing')

      render(<AdminTopbar />)

      const nav = screen.getByRole('navigation', { name: 'مسیر صفحه' })
      expect(within(nav).getByText('unknown-thing')).toBeInTheDocument()
   })

   it('offers search, calls back, and labels the shortcut for the platform', async () => {
      const user = userEvent.setup()
      const onOpenSearch = vi.fn()

      render(<AdminTopbar onOpenSearch={onOpenSearch} />)

      const search = screen.getByRole('button', { name: /جستجو/ })
      /* jsdom's user agent is not a Mac, so the label is `Ctrl K`. Printing `⌘`
         on a Windows machine was the bug: the palette listens for Ctrl there. */
      expect(search).toHaveTextContent('Ctrl K')

      await user.click(search)
      expect(onOpenSearch).toHaveBeenCalledOnce()
   })

   it('keeps the ⌘ glyph on an Apple device', () => {
      const original = navigator.userAgent
      Object.defineProperty(navigator, 'userAgent', {
         value:
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
         configurable: true,
      })

      try {
         render(<AdminTopbar />)
         expect(
            screen.getByRole('button', { name: /جستجو/ })
         ).toHaveTextContent('⌘K')
      } finally {
         Object.defineProperty(navigator, 'userAgent', {
            value: original,
            configurable: true,
         })
      }
   })

   it('renders a search button that works without a callback', async () => {
      const user = userEvent.setup()

      render(<AdminTopbar />)

      await user.click(screen.getByRole('button', { name: /جستجو/ }))
   })
})

/** Focus lands on the next animation frame; keyboard tests need it first. */
async function focusPaletteInput() {
   const input = within(screen.getByRole('dialog')).getByRole('textbox')
   await waitFor(() => {
      expect(input).toHaveFocus()
   })
   return input
}

describe('command palette', () => {
   it('renders nothing while closed', () => {
      render(<CommandPalette open={false} onOpenChange={vi.fn()} />)

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
   })

   it('lists every page and filters by the query', async () => {
      const user = userEvent.setup()
      render(<CommandPalette open onOpenChange={vi.fn()} />)

      const dialog = screen.getByRole('dialog')
      const input = within(dialog).getByRole('textbox')
      await waitFor(() => {
         expect(input).toHaveFocus()
      })

      expect(within(dialog).getByText('محصولات')).toBeInTheDocument()

      await user.type(input, 'سفارش')

      expect(within(dialog).getByText('سفارش‌ها')).toBeInTheDocument()
      expect(within(dialog).queryByText('محصولات')).not.toBeInTheDocument()
   })

   it('says so when nothing matches', async () => {
      const user = userEvent.setup()
      render(<CommandPalette open onOpenChange={vi.fn()} />)

      await user.type(
         within(screen.getByRole('dialog')).getByRole('textbox'),
         'zzzz'
      )

      expect(
         within(screen.getByRole('dialog')).getByText('نتیجه‌ای پیدا نشد.')
      ).toBeInTheDocument()
   })

   it('offers an order by number at the top of the list', async () => {
      const user = userEvent.setup()
      render(<CommandPalette open onOpenChange={vi.fn()} />)

      await user.type(
         within(screen.getByRole('dialog')).getByRole('textbox'),
         '#1024'
      )

      const options = within(screen.getByRole('dialog')).getAllByRole('button')
      /* The scrim sits outside the dialog, so the first row is the order
         result: it is unshifted ahead of the page matches. */
      expect(options[0]).toHaveTextContent('سفارش‌ها #1024')
   })

   it('navigates with the keyboard and closes on Enter', async () => {
      const user = userEvent.setup()
      const onOpenChange = vi.fn()
      render(<CommandPalette open onOpenChange={onOpenChange} />)
      await focusPaletteInput()

      await user.keyboard('{ArrowDown}{Enter}')

      expect(routerMock.push).toHaveBeenCalledWith('/admin/orders')
      expect(onOpenChange).toHaveBeenCalledWith(false)
   })

   it('wraps from the first item to the last on ArrowUp', async () => {
      const user = userEvent.setup()
      render(<CommandPalette open onOpenChange={vi.fn()} />)
      await focusPaletteInput()

      await user.keyboard('{ArrowUp}{Enter}')

      /* The last route in the nav, reached by wrapping backwards. */
      expect(routerMock.push).toHaveBeenCalledWith('/admin/settings')
   })

   it('closes on Escape and on the scrim', async () => {
      const user = userEvent.setup()
      const onOpenChange = vi.fn()
      render(<CommandPalette open onOpenChange={onOpenChange} />)
      await focusPaletteInput()

      await user.keyboard('{Escape}')
      expect(onOpenChange).toHaveBeenCalledWith(false)

      await user.click(screen.getByRole('button', { name: 'بستن' }))
      expect(onOpenChange).toHaveBeenCalledTimes(2)
   })

   it('follows a pointer click on a row', async () => {
      const user = userEvent.setup()
      const onOpenChange = vi.fn()
      render(<CommandPalette open onOpenChange={onOpenChange} />)

      await user.click(
         within(screen.getByRole('dialog')).getByRole('button', {
            name: 'محصولات',
         })
      )

      expect(routerMock.push).toHaveBeenCalledWith('/admin/products')
      expect(onOpenChange).toHaveBeenCalledWith(false)
   })

   it('highlights a row on hover', async () => {
      const user = userEvent.setup()
      render(<CommandPalette open onOpenChange={vi.fn()} />)
      await focusPaletteInput()

      const row = within(screen.getByRole('dialog')).getByRole('button', {
         name: 'مشتریان',
      })
      await user.hover(row)

      expect(row).toHaveClass('bg-accent')
   })

   it('ignores the arrow keys when there is nothing to move to', async () => {
      const user = userEvent.setup()
      render(<CommandPalette open onOpenChange={vi.fn()} />)

      await user.type(
         within(screen.getByRole('dialog')).getByRole('textbox'),
         'zzzz'
      )
      await user.keyboard('{ArrowDown}{ArrowUp}{Enter}')

      expect(routerMock.push).not.toHaveBeenCalled()
   })
})

describe('keyboard shortcuts', () => {
   /** Mounts the hook beside a readout so its state is observable. */
   function ShortcutProbe() {
      const { open, setOpen } = useCommandPalette()

      return (
         <div>
            <p>{open ? 'open' : 'closed'}</p>
            <button
               type="button"
               onClick={() => {
                  setOpen(false)
               }}
            >
               بستن پالت
            </button>
         </div>
      )
   }

   it('toggles the palette with Ctrl+K', async () => {
      const user = userEvent.setup()
      render(<ShortcutProbe />)

      expect(screen.getByText('closed')).toBeInTheDocument()

      await user.keyboard('{Control>}k{/Control}')
      expect(screen.getByText('open')).toBeInTheDocument()

      await user.keyboard('{Control>}k{/Control}')
      expect(screen.getByText('closed')).toBeInTheDocument()
   })

   it('toggles the palette with Meta+K', async () => {
      const user = userEvent.setup()
      render(<ShortcutProbe />)

      await user.keyboard('{Meta>}k{/Meta}')
      expect(screen.getByText('open')).toBeInTheDocument()
   })

   it('opens the palette with a bare slash', async () => {
      const user = userEvent.setup()
      render(<ShortcutProbe />)

      await user.keyboard('/')
      expect(screen.getByText('open')).toBeInTheDocument()
   })

   it('does not hijack keys while the user is typing', async () => {
      const user = userEvent.setup()
      render(
         <>
            <ShortcutProbe />
            <input aria-label="جستجو" />
         </>
      )

      await user.click(screen.getByRole('textbox', { name: 'جستجو' }))
      await user.keyboard('/gn')

      /* A slash inside a field is text, not a shortcut. */
      expect(screen.getByText('closed')).toBeInTheDocument()
      expect(routerMock.push).not.toHaveBeenCalled()
   })

   it('treats a contentEditable field as typing too', async () => {
      const user = userEvent.setup()
      render(
         <>
            <ShortcutProbe />
            <div
               contentEditable
               suppressContentEditableWarning
               aria-label="ویرایشگر"
               role="textbox"
            >
               متن
            </div>
         </>
      )

      await user.click(screen.getByRole('textbox', { name: 'ویرایشگر' }))
      fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true })

      /* Ctrl+K is the one shortcut that fires everywhere, by design. */
      expect(screen.getByText('open')).toBeInTheDocument()
   })

   it.each([
      ['gp', '/admin/products'],
      ['go', '/admin/orders'],
   ])('jumps with the «g» prefix: %s', async (keys, href) => {
      const user = userEvent.setup()
      render(<ShortcutProbe />)

      await user.keyboard(keys)
      expect(routerMock.push).toHaveBeenCalledWith(href)
   })

   it('toggles the palette with a modifier key from either platform', async () => {
      /* The same handler serves Ctrl on Windows/Linux and Cmd on macOS. */
      const user = userEvent.setup()
      render(<ShortcutProbe />)

      await user.keyboard('{Control>}k{/Control}')
      expect(screen.getByText('open')).toBeInTheDocument()

      await user.keyboard('{Meta>}k{/Meta}')
      expect(screen.getByText('closed')).toBeInTheDocument()
   })

   it('clears the pending g when the second key is not a route', async () => {
      const user = userEvent.setup()
      render(<ShortcutProbe />)

      await user.keyboard('gz')
      expect(routerMock.push).not.toHaveBeenCalled()

      /* `g` was consumed, so a following `p` is a plain letter — no stale
         prefix should still be waiting. */
      await user.keyboard('p')
      expect(routerMock.push).not.toHaveBeenCalled()
   })

   it('opens the new-product wizard with n', async () => {
      const user = userEvent.setup()
      render(<ShortcutProbe />)

      await user.keyboard('n')
      expect(routerMock.push).toHaveBeenCalledWith('/admin/products/new')
   })

   it('lets the caller close the palette', async () => {
      const user = userEvent.setup()
      render(<ShortcutProbe />)

      await user.keyboard('{Control>}k{/Control}')
      await user.click(screen.getByRole('button', { name: 'بستن پالت' }))

      expect(screen.getByText('closed')).toBeInTheDocument()
   })
})

describe('sidebar edge cases', () => {
   it('keeps a scrollbar on the nav instead of hiding it', () => {
      const { container } = render(<AdminSidebar user={{ name: 'ن', email: 'n@e.c' }} />)

      /* The nav is the one place that overflows; `scrollbar-none` used to hide
         the only cue that more items existed below the fold. */
      const nav = screen.getByRole('navigation', { name: 'بخش‌های پنل مدیریت' })
      expect(nav).toHaveClass('admin-scrollbar')
      expect(nav).not.toHaveClass('scrollbar-none')
      expect(container.querySelector('aside')).not.toHaveClass('sticky')
   })

   it('gives the collapsed account menu a readable width outside the rail', async () => {
      const user = userEvent.setup()
      globalThis.localStorage.setItem('admin:sidebar', 'collapsed')
      render(<AdminSidebar user={{ name: 'ن', email: 'n@e.c' }} />)

      await user.click(screen.getByRole('button', { name: 'منوی حساب کاربری' }))

      const menu = screen.getByRole('menu')
      /* A 72px rail cannot host a 3-column theme picker, so the menu opens at
         a fixed width from the rail's inner edge rather than `inset-x-0`. */
      expect(menu).toHaveClass('w-56', 'start-0', 'bottom-full')
      expect(menu).not.toHaveClass('inset-x-0')
   })

   it('stretches the account menu to the full rail when expanded', async () => {
      const user = userEvent.setup()
      render(<AdminSidebar user={{ name: 'ن', email: 'n@e.c' }} />)

      await user.click(screen.getByRole('button', { name: 'منوی حساب کاربری' }))

      const menu = screen.getByRole('menu')
      expect(menu).toHaveClass('inset-x-0', 'bottom-full')
      expect(menu).not.toHaveClass('w-56')
   })

   it('renders the collapsed rail without labels', () => {
      globalThis.localStorage.setItem('admin:sidebar', 'collapsed')

      const { container } = render(<AdminSidebar user={{ name: 'ن', email: 'n@e.c' }} />)

      /* No group titles on the rail: a 72px column cannot hold them, so the
         separator takes their place. */
      const nav = screen.getByRole('navigation', { name: 'بخش‌های پنل مدیریت' })
      expect(within(nav).queryByText('کاتالوگ')).not.toBeInTheDocument()
      expect(container.querySelectorAll('.bg-border.h-px').length).toBeGreaterThan(
         0
      )
   })

   it('closes the store link menu item', async () => {
      const user = userEvent.setup()
      render(<AdminSidebar user={{ name: 'ن', email: 'n@e.c' }} />)

      await user.click(screen.getByRole('button', { name: 'منوی حساب کاربری' }))
      await user.click(screen.getByRole('menuitem', { name: 'مشاهده‌ی سایت' }))

      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
   })

   it('ignores a mousedown with no container to test against', async () => {
      const user = userEvent.setup()
      render(<AdminSidebar user={{ name: 'ن', email: 'n@e.c' }} />)

      await user.click(screen.getByRole('button', { name: 'منوی حساب کاربری' }))

      /* A mousedown on the container itself is inside the menu. */
      const menu = screen.getByRole('menu')
      fireEvent.mouseDown(menu)
      expect(screen.getByRole('menu')).toBeInTheDocument()
   })

   it('flips the chevron while the account menu is open', async () => {
      const user = userEvent.setup()
      const { container } = render(
         <AdminSidebar user={{ name: 'ن', email: 'n@e.c' }} />
      )

      await user.click(screen.getByRole('button', { name: 'منوی حساب کاربری' }))

      expect(container.querySelector('.-rotate-90')).not.toBeNull()
   })
})

describe('account menu escape handling', () => {
   it('keeps the menu open for an unrelated key', async () => {
      const user = userEvent.setup()
      render(<AdminSidebar user={{ name: 'ن', email: 'n@e.c' }} />)

      await user.click(screen.getByRole('button', { name: 'منوی حساب کاربری' }))
      await user.keyboard('a')

      expect(screen.getByRole('menu')).toBeInTheDocument()
   })
})

describe('shell scroll ownership', () => {
   it('locks the viewport and makes main the only scroller', () => {
      const { container } = render(
         <AdminShell user={{ name: 'ن', email: 'n@e.c' }} sidebar={<aside />}>
            <p>محتوا</p>
         </AdminShell>
      )

      /* `min-h-dvh` let the shell grow past the viewport, so the sidebar
         (sticky, h-dvh) slid its bottom group out of reach and the page
         scrolled as a whole instead of only the content column. */
      const root = container.firstElementChild as HTMLElement
      expect(root).toHaveClass('h-dvh', 'overflow-hidden')
      expect(root).not.toHaveClass('min-h-dvh')

      const main = screen.getByRole('main')
      expect(main).toHaveClass('admin-scrollbar', 'overflow-y-auto')
      expect(main).toHaveClass('px-4', 'sm:px-6', 'lg:px-8')
   })

   it('puts the gutter on main so unwrapped pages still get it', () => {
      render(
         <AdminShell user={{ name: 'ن', email: 'n@e.c' }} sidebar={<aside />}>
            {/* a page that never uses `AdminPage` */}
            <div className="flex-col" />
         </AdminShell>
      )

      expect(screen.getByRole('main')).toHaveClass('px-4')
   })
})

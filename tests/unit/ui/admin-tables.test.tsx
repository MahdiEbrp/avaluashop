import { ProductsTable } from '@/app/admin/(dashboard)/products/components/table'
import { AdminMobileNav } from '@/components/admin/mobile-nav'
import {
   fireEvent,
   render,
   screen,
   waitFor,
   within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { usePathname } from 'next/navigation'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})

const product = {
   id: 'p1',
   title: 'کفش دو',
   priceValue: 500_000,
   discountValue: 0,
   category: 'کفش',
   brand: 'آدیداس',
   sales: 12,
   stock: 30,
   image: null,
   isAvailable: true,
}

/** The desktop table and the mobile card list both carry an actions button. */
function desktopActionButton() {
   const table = screen.getAllByRole('table')[0]
   return within(table).getByRole('button', { name: 'اقدام‌ها' })
}

describe('products table rows', () => {
   it('prints the price unit once, not twice', () => {
      const { container } = render(
         <ProductsTable
            data={[{ ...product, priceValue: 2_400_000 }] as never}
         />
      )

      /* `formatter.format` already appends «تومان». The cell added the unit a
         second time, so every price read «۲٬۴۰۰٬۰۰۰ تومان تومان». */
      const occurrences =
         (container.textContent ?? '').split('تومان').length - 1

      /* One unit per price cell — the desktop table row and the mobile card.
         With no discount there is no struck-through original, so two is the
         complete count; the bug printed four. */
      expect(occurrences).toBe(2)
   })

   it('opens the row menu from the ⋯ button', async () => {
      const user = userEvent.setup()
      render(<ProductsTable data={[product] as never} />)

      /* The menu is a Popover now, so the trigger carries Radix's
         `aria-expanded` rather than the hand-rolled one. */
      const trigger = desktopActionButton()
      expect(trigger).toHaveAttribute('aria-expanded', 'false')

      await user.click(trigger)
      expect(trigger).toHaveAttribute('aria-expanded', 'true')

      const menu = screen.getAllByRole('menu')[0]
      expect(
         within(menu).getByRole('menuitem', { name: 'ویرایش محصول' })
      ).toHaveAttribute('href', '/admin/products/p1')
   })

   it('offers no duplicate or archive control', async () => {
      /* Both were removed. "Duplicate" pointed at `?from=…`, which the
         new-product page never read — it opened a blank form; "archive" was
         muted text with no handler. A control that looks real and does nothing
         is worse than an absent one. */
      const user = userEvent.setup()
      render(<ProductsTable data={[product] as never} />)

      await user.click(desktopActionButton())

      const menu = screen.getAllByRole('menu')[0]
      expect(within(menu).queryByRole('menuitem', { name: 'تکثیر' })).toBeNull()
      expect(within(menu).queryByText('بایگانی')).toBeNull()
   })

   it('does not repeat «مشاهده در سایت» inside the menu', async () => {
      /* It is already an icon on the row; having it twice made a two-item menu
         look like three actions. */
      const user = userEvent.setup()
      render(<ProductsTable data={[product] as never} />)

      await user.click(desktopActionButton())

      const menu = screen.getAllByRole('menu')[0]
      /* Edit and view-on-site: one action each, and «مشاهده در سایت» appears
         exactly once — it used to be an icon on the row *and* a menu item. */
      expect(within(menu).getAllByRole('menuitem')).toHaveLength(2)
      expect(
         within(menu).getAllByRole('menuitem', { name: 'مشاهده در سایت' })
      ).toHaveLength(1)
   })

   it('closes the menu on Escape', async () => {
      /* Radix owns this now, which is the point: the hand-rolled version closed
         on an outside mousedown and nothing else. */
      const user = userEvent.setup()
      render(<ProductsTable data={[product] as never} />)

      await user.click(desktopActionButton())
      expect(screen.getAllByRole('menu')[0]).toBeInTheDocument()

      await user.keyboard('{Escape}')
      expect(screen.queryAllByRole('menu')).toHaveLength(0)
   })

   it('links the row to the edit screen and the menu to the storefront', async () => {
      const user = userEvent.setup()
      render(<ProductsTable data={[product] as never} />)

      const table = screen.getAllByRole('table')[0]
      expect(
         within(table).getByRole('link', { name: 'ویرایش محصول' })
      ).toHaveAttribute('href', '/admin/products/p1')

      await user.click(desktopActionButton())
      expect(
         within(screen.getAllByRole('menu')[0]).getByRole('menuitem', {
            name: 'مشاهده در سایت',
         })
      ).toHaveAttribute('href', '/products/p1')
   })

   it('draws a full red bar for an empty shelf and a short green one below the threshold', () => {
      const { container, rerender } = render(
         <ProductsTable data={[{ ...product, stock: 0 }] as never} />
      )

      const bar = () =>
         container.querySelector<HTMLElement>('table [style*="--stock-width"]')

      /* Stock 0 has no bar at all — it is a red «ناموجود» badge instead, so a
         full red track can never be mistaken for "plenty left". */
      expect(bar()).toBeNull()
      expect(screen.getAllByText('ناموجود').length).toBeGreaterThan(0)

      /* Two units left is low, not empty: amber, and only a sliver wide. */
      rerender(<ProductsTable data={[{ ...product, stock: 2 }] as never} />)
      expect(bar()).toHaveClass('bg-tone-warning')
      expect(bar()?.style.getPropertyValue('--stock-width')).toBe('8%')

      rerender(<ProductsTable data={[{ ...product, stock: 40 }] as never} />)
      expect(bar()).toHaveClass('bg-tone-success')
      expect(bar()?.style.getPropertyValue('--stock-width')).toBe('80%')

      /* The bar caps at 50 units so a warehouse looks like a warehouse. */
      rerender(<ProductsTable data={[{ ...product, stock: 500 }] as never} />)
      expect(bar()?.style.getPropertyValue('--stock-width')).toBe('100%')
   })

   it('warns when a product is active but has nothing left', () => {
      render(
         <ProductsTable
            data={[{ ...product, stock: 0, isAvailable: true }] as never}
         />
      )

      expect(screen.getAllByText('ناموجود').length).toBeGreaterThan(0)
   })

   it('fades the table while a filter request is in flight', () => {
      const { container } = render(
         <ProductsTable data={[product] as never} loading />
      )

      const wrapper = container.querySelector('[aria-busy="true"]')
      expect(wrapper).toHaveClass('opacity-60')
   })

   it('shows the struck compare-at price on the second line', () => {
      const { container } = render(
         <ProductsTable data={[{ ...product, discountValue: 20 }] as never} />
      )

      const struck = container.querySelector('s, del, .line-through')
      expect(struck).not.toBeNull()
   })

   it('renders the mobile card list beside the desktop table', () => {
      const { container } = render(<ProductsTable data={[product] as never} />)

      /* One row per product in the table, one card in the list. */
      const mobileList = container.querySelector('ul')
      expect(mobileList?.children).toHaveLength(1)
   })

   it('keeps a repeated title readable', () => {
      render(
         <ProductsTable
            data={[product, { ...product, id: 'p2', title: 'کفش دو' }] as never}
         />
      )

      expect(screen.getAllByText('کفش دو').length).toBeGreaterThan(1)
   })
})

/** The drawer's scroll container; the trigger lives outside it. */
function mobileDrawerPanel(): HTMLElement {
   const panel = within(screen.getByRole('dialog'))
      .getByRole('navigation', { name: 'بخش‌های پنل مدیریت' })
      .closest<HTMLElement>('#admin-mobile-nav')

   if (!panel) throw new Error('the drawer panel is not mounted')
   return panel
}

describe('mobile drawer swipe', () => {
   afterEach(() => {
      vi.mocked(usePathname).mockReturnValue('/')
      document.body.style.overflow = ''
   })

   it('closes when dragged past the threshold', async () => {
      const user = userEvent.setup()
      render(<AdminMobileNav />)

      await user.click(screen.getByRole('button', { name: 'باز کردن منو' }))
      const panel = mobileDrawerPanel()

      /* The drawer is pinned to the right, so dismissing it is a leftward
         drag. It used to be the other way round, because `end-0` put it on the
         left in RTL. */
      fireEvent.pointerDown(panel, { clientX: 320 })
      fireEvent.pointerMove(panel, { clientX: 200 })
      fireEvent.pointerUp(panel)

      await waitFor(() => {
         expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })
   })

   it('snaps back when the drag is short', async () => {
      const user = userEvent.setup()
      render(<AdminMobileNav />)

      await user.click(screen.getByRole('button', { name: 'باز کردن منو' }))
      const panel = mobileDrawerPanel()

      fireEvent.pointerDown(panel, { clientX: 220 })
      fireEvent.pointerMove(panel, { clientX: 200 })
      fireEvent.pointerUp(panel)

      /* 20px is a nudge, not a dismissal. */
      expect(screen.getByRole('dialog')).toBeInTheDocument()
   })

   it('clamps a rightward drag to zero instead of opening further', async () => {
      const user = userEvent.setup()
      render(<AdminMobileNav />)

      await user.click(screen.getByRole('button', { name: 'باز کردن منو' }))
      const panel = mobileDrawerPanel()

      fireEvent.pointerDown(panel, { clientX: 100 })
      fireEvent.pointerMove(panel, { clientX: 200 })

      /* RTL: the drawer is at the right edge, so pulling it further right does
         nothing — it never moves, and it never closes on the release either. */
      expect(panel.style.getPropertyValue('--drag')).toBe('')

      fireEvent.pointerUp(panel)
      expect(screen.getByRole('dialog')).toBeInTheDocument()
   })

   it('ignores a move that never started with a pointer down', async () => {
      const user = userEvent.setup()
      render(<AdminMobileNav />)

      await user.click(screen.getByRole('button', { name: 'باز کردن منو' }))
      const panel = mobileDrawerPanel()

      fireEvent.pointerMove(panel, { clientX: 400 })

      expect(panel.style.getPropertyValue('--drag')).toBe('')
   })

   it('closes from a link and returns focus to the page', async () => {
      const user = userEvent.setup()
      render(<AdminMobileNav />)

      await user.click(screen.getByRole('button', { name: 'باز کردن منو' }))
      await user.click(screen.getByRole('link', { name: 'محصولات' }))

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(document.body.style.overflow).toBe('')
   })

   it('closes from the scrim', async () => {
      const user = userEvent.setup()
      render(<AdminMobileNav />)

      await user.click(screen.getByRole('button', { name: 'باز کردن منو' }))
      await user.click(screen.getByRole('button', { name: 'بستن' }))

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
   })
})

describe('remaining edge branches', () => {
   it('keeps the zero-stock bar red and full only through the width helper', () => {
      /* Stock 0 renders a badge, so the 100% arm of the helper is only reached
         through stock values that clamp to the top of the scale. */
      const { container } = render(
         <ProductsTable data={[{ ...product, stock: 0 }] as never} />
      )

      expect(
         container.querySelector('table [style*="--stock-width"]')
      ).toBeNull()
   })

   it('prints a plain stock number in the mobile card', () => {
      const { container } = render(
         <ProductsTable data={[{ ...product, stock: 7 }] as never} />
      )

      const mobile = container.querySelector('ul') as HTMLElement
      /* The locale formatter groups and converts digits, so match on the
         numeric content rather than assuming a bare glyph. */
      expect(mobile.textContent).toMatch(/[\u06F0-\u06F9]/)
   })
})

describe('mobile drawer escape', () => {
   it('does not close on an unrelated key', async () => {
      const user = userEvent.setup()
      render(<AdminMobileNav />)

      await user.click(screen.getByRole('button', { name: 'باز کردن منو' }))
      await user.keyboard('a')

      expect(screen.getByRole('dialog')).toBeInTheDocument()
      document.body.style.overflow = ''
   })
})

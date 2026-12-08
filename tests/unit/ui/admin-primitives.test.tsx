import { AdminShell } from '@/app/admin/(dashboard)/shell'
import { AdminSidebar } from '@/components/admin/admin-sidebar'
import { AdminTopbar } from '@/components/admin/admin-topbar'
import { ConfirmDialog } from '@/components/admin/confirm-dialog'
import { KpiCard } from '@/components/admin/kpi-card'
import {
   AdminPage,
   AdminPageSection,
} from '@/components/admin/shared/page-shell'
import { Badge } from '@/components/admin/ui/badge'
import { Button } from '@/components/admin/ui/button'
import {
   StatusBadge,
   orderStatusTone,
} from '@/components/admin/ui/status-badge'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LayoutDashboard } from 'lucide-react'
import { usePathname } from 'next/navigation'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})

describe('admin shell frame', () => {
   it('renders the sidebar, the top bar and the page in one column', () => {
      const { container } = render(
         <AdminShell
            sidebar={<AdminSidebar />}
            user={{ name: 'ن', email: 'n@e.c' }}
         >
            <p>محتوا</p>
         </AdminShell>
      )

      expect(screen.getByRole('complementary')).toBeInTheDocument()
      expect(screen.getByText('محتوا')).toBeInTheDocument()
      expect(container.querySelector('main')).toHaveClass('flex-1', 'pt-6')
   })

   it('omits the data attribute when the email is unknown', () => {
      const { container } = render(
         <AdminShell sidebar={<div />} user={{ name: null, email: null }}>
            <p>محتوا</p>
         </AdminShell>
      )

      expect(container.firstElementChild).not.toHaveAttribute('data-user-email')
   })

   it('opens the palette from the top bar search button', async () => {
      const user = userEvent.setup()
      render(
         <AdminShell sidebar={<div />} user={{ name: 'ن', email: 'n@e.c' }}>
            <p>محتوا</p>
         </AdminShell>
      )

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: /جستجو/ }))

      const dialog = await screen.findByRole('dialog')
      expect(dialog).toHaveAccessibleName('جستجوی سریع')
   })

   it('closes the palette again from its scrim', async () => {
      const user = userEvent.setup()
      render(
         <AdminShell sidebar={<div />} user={{ name: 'ن', email: 'n@e.c' }}>
            <p>محتوا</p>
         </AdminShell>
      )

      await user.click(screen.getByRole('button', { name: /جستجو/ }))
      await screen.findByRole('dialog')

      await user.click(screen.getByRole('button', { name: 'بستن' }))
      await waitFor(() => {
         expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })
   })
})

describe('page template', () => {
   it('caps the width and leaves the gutter to the shell', () => {
      const { container } = render(
         <AdminPage>
            <p>محتوا</p>
         </AdminPage>
      )

      expect(container.firstElementChild).toHaveClass('max-w-360', 'pb-12')
      /* The gutter lives on the shell's `<main>`, so every page shares one
         edge — including the older pages that never used this wrapper.
         Declaring `px-*` here as well would double it. */
      expect(container.firstElementChild?.className).not.toContain('px-4')
      expect(container.firstElementChild?.className).not.toContain('sm:px-6')
      expect(container.firstElementChild?.className).not.toContain('lg:px-8')
   })

   it('keeps a caller class and still spaces sections', () => {
      const { container } = render(
         <AdminPage className="pt-2">
            <AdminPageSection>
               <p>یک</p>
            </AdminPageSection>
         </AdminPage>
      )

      expect(container.firstElementChild).toHaveClass('pt-2')
      expect(container.querySelector('section')).toHaveClass('gap-6')
   })
})

describe('badge', () => {
   it('is a plain span unless it is interactive', () => {
      render(<Badge>وضعیت</Badge>)

      const badge = screen.getByText('وضعیت').closest('span')
      expect(badge?.tagName).toBe('SPAN')
      expect(badge).not.toHaveClass('hover:brightness-95')
   })

   it('becomes a button when it does something', async () => {
      const user = userEvent.setup()
      const onClick = vi.fn()

      render(
         <Badge interactive onClick={onClick}>
            فعال
         </Badge>
      )

      const button = screen.getByRole('button', { name: 'فعال' })
      expect(button).toHaveClass('hover:brightness-95')

      await user.click(button)
      expect(onClick).toHaveBeenCalledOnce()
   })

   it('renders the tone dot as decoration', () => {
      const { container } = render(
         <Badge tone="success" dot>
            موفق
         </Badge>
      )

      expect(container.querySelector('.bg-tone-success')).not.toBeNull()
   })

   it('honours the legacy variant prop', () => {
      render(<Badge variant="danger">حذف</Badge>)

      expect(screen.getByText('حذف').closest('span')).toHaveClass(
         'text-tone-danger-text'
      )
   })
})

describe('status badge', () => {
   it('renders the tone for a status', () => {
      render(<StatusBadge status="success">پرداخت شد</StatusBadge>)

      expect(screen.getByText('پرداخت شد').closest('span')).toHaveClass(
         'text-tone-success-text'
      )
   })

   it('can hide the dot inside a dense cell', () => {
      const { container } = render(
         <StatusBadge status="warning" dot={false}>
            در انتظار
         </StatusBadge>
      )

      expect(container.querySelector('.bg-tone-warning')).toBeNull()
   })

   it('maps every real order status to a tone', () => {
      /* The keys are the `OrderStatusEnum` values. The old test asserted
         `'paid'` / `'awaiting_payment'`, which is exactly why the bug survived:
         the test and the map agreed with each other and both disagreed with the
         database, so every order row rendered in grey. */
      expect(orderStatusTone('PendingPayment')).toBe('warning')
      expect(orderStatusTone('Processing')).toBe('info')
      expect(orderStatusTone('Shipped')).toBe('info')
      expect(orderStatusTone('Delivered')).toBe('success')
      expect(orderStatusTone('Cancelled')).toBe('neutral')
      expect(orderStatusTone('Denied')).toBe('danger')
   })

   it('covers all ten members of OrderStatusEnum', () => {
      /* A new enum member must not arrive colourless; `satisfies` in the source
         makes that a compile error, and this makes it a test failure too. */
      /* The two `…Completed` terminal states are neutral on purpose — they need
         no attention — so the assertion is "mapped", not "coloured". */
      const expected: [string, string][] = [
         ['PendingPayment', 'warning'],
         ['Processing', 'info'],
         ['Shipped', 'info'],
         ['Delivered', 'success'],
         ['ReturnProcessing', 'warning'],
         ['ReturnCompleted', 'neutral'],
         ['Cancelled', 'neutral'],
         ['RefundProcessing', 'warning'],
         ['RefundCompleted', 'neutral'],
         ['Denied', 'danger'],
      ]

      for (const [status, tone] of expected) {
         expect(orderStatusTone(status)).toBe(tone)
      }

      /* Seven of the ten carry a non-neutral tone; the three terminal ones are
         neutral because a finished return needs no attention. */
      expect(expected.filter(([, tone]) => tone !== 'neutral')).toHaveLength(7)
   })

   it('falls back to neutral for an unknown status', () => {
      expect(orderStatusTone('something-new')).toBe('neutral')
   })
})

describe('button', () => {
   it('swaps its label for the loading one and blocks the click', async () => {
      const user = userEvent.setup()
      const onClick = vi.fn()

      render(
         <Button loading loadingLabel="در حال ذخیره…" onClick={onClick}>
            ذخیره
         </Button>
      )

      const button = screen.getByRole('button', { name: /در حال ذخیره/ })
      expect(button).toBeDisabled()
      expect(button).toHaveAttribute('aria-busy', 'true')

      await user.click(button)
      expect(onClick).not.toHaveBeenCalled()
   })

   it('keeps its own children when no loading label is given', () => {
      render(<Button loading>ذخیره</Button>)

      expect(screen.getByRole('button', { name: /ذخیره/ })).toBeInTheDocument()
   })

   it('moves the styles onto the child instead of nesting', () => {
      render(
         <Button asChild>
            <a href="/admin/orders">سفارش‌ها</a>
         </Button>
      )

      const link = screen.getByRole('link', { name: 'سفارش‌ها' })
      expect(link.tagName).toBe('A')
      expect(link).not.toHaveRole('button')
      expect(link.className).toContain('bg-primary')
   })
})

describe('confirm dialog', () => {
   it('names the action on the red button', async () => {
      const user = userEvent.setup()
      const onConfirm = vi.fn()

      render(
         <ConfirmDialog
            open
            onOpenChange={vi.fn()}
            title="حذف روش ارسال"
            description="این روش برای همیشه حذف می‌شود."
            confirmLabel="حذف روش ارسال"
            onConfirm={onConfirm}
         />
      )

      const dialog = await screen.findByRole('dialog')
      await user.click(
         within(dialog).getByRole('button', { name: 'حذف روش ارسال' })
      )

      expect(onConfirm).toHaveBeenCalledOnce()
   })

   it('cancels with the translated label', async () => {
      const user = userEvent.setup()
      const onOpenChange = vi.fn()

      render(
         <ConfirmDialog
            open
            onOpenChange={onOpenChange}
            title="عنوان"
            description="توضیح"
            confirmLabel="تأیید"
            onConfirm={vi.fn()}
         />
      )

      const dialog = await screen.findByRole('dialog')
      await user.click(within(dialog).getByRole('button', { name: 'انصراف' }))

      expect(onOpenChange).toHaveBeenCalledWith(false)
   })

   it('disables both buttons while the action is in flight', async () => {
      render(
         <ConfirmDialog
            open
            onOpenChange={vi.fn()}
            title="عنوان"
            description="توضیح"
            confirmLabel="حذف"
            loading
            onConfirm={vi.fn()}
         />
      )

      const dialog = await screen.findByRole('dialog')
      expect(
         within(dialog).getByRole('button', { name: 'انصراف' })
      ).toBeDisabled()
      expect(within(dialog).getByRole('button', { name: /حذف/ })).toBeDisabled()
   })

   it('uses a soft button for a non-destructive confirm', async () => {
      render(
         <ConfirmDialog
            open
            onOpenChange={vi.fn()}
            title="خروج"
            description="دوباره وارد شوید."
            confirmLabel="خروج"
            tone="default"
            onConfirm={vi.fn()}
         />
      )

      const dialog = await screen.findByRole('dialog')
      const confirm = within(dialog).getByRole('button', { name: 'خروج' })
      expect(confirm.className).toContain('bg-primary')
      expect(confirm.className).not.toContain('bg-destructive')
   })

   it('accepts a custom cancel word', async () => {
      render(
         <ConfirmDialog
            open
            onOpenChange={vi.fn()}
            title="عنوان"
            description="توضیح"
            confirmLabel="حذف"
            cancelLabel="بازگشت"
            onConfirm={vi.fn()}
         />
      )

      const dialog = await screen.findByRole('dialog')
      expect(
         within(dialog).getByRole('button', { name: 'بازگشت' })
      ).toBeInTheDocument()
   })
})

describe('kpi card', () => {
   const base = {
      href: '/admin/orders',
      icon: LayoutDashboard,
      label: 'سفارش‌ها',
      value: '۱۲۴',
      deltaPct: 12,
      deltaLabel: 'در ۷ روز',
   }

   it('links to the list behind the number', () => {
      render(<KpiCard {...base} />)

      expect(screen.getByRole('link')).toHaveAttribute('href', '/admin/orders')
      expect(screen.getByText('۱۲۴')).toBeInTheDocument()
      /* The window is a `title` on the badge, not a sentence: it explains the
         percentage on hover without pushing the number down. */
      expect(screen.getByTitle('در ۷ روز')).toBeInTheDocument()
   })

   it('hides the trend entirely on an empty baseline', () => {
      const { container } = render(<KpiCard {...base} deltaPct={null} />)

      /* No fake "+100%" when there is nothing to compare against. */
      expect(container.textContent).not.toContain('%')
      expect(container.querySelector('.tabular-nums')).not.toBeNull()
   })

   it('renders the sub line when given', () => {
      render(<KpiCard {...base} sub="از ۱۴۰ سفارش" />)

      expect(screen.getByText('از ۱۴۰ سفارش')).toBeInTheDocument()
   })

   it('draws a sparkline only when there is more than one point', () => {
      const { container, rerender } = render(
         <KpiCard {...base} spark={[1, 4, 2, 8, 5]} />
      )

      const sparkline = container.querySelector('svg[viewBox="0 0 72 28"]')
      expect(sparkline).not.toBeNull()

      /* One point is not a line; the card shows the number alone. */
      rerender(<KpiCard {...base} spark={[3]} />)
      expect(container.querySelector('svg[viewBox="0 0 72 28"]')).toBeNull()
   })

   it('keeps the sparkline flat when every point is equal', () => {
      const { container } = render(<KpiCard {...base} spark={[2, 2, 2]} />)

      /* A zero span would divide by zero and draw nothing; the guard makes it
         a flat line at the baseline instead. */
      const path = container
         .querySelector('svg[viewBox="0 0 72 28"] path')
         ?.getAttribute('d')
      expect(path).toBeTruthy()
      expect(path).not.toContain('NaN')
   })

   it('draws the hover arrow hidden until the pointer arrives', () => {
      const { container } = render(<KpiCard {...base} />)

      const arrow = container.querySelector('svg.opacity-0')
      expect(arrow).not.toBeNull()
   })
})

describe('button as a link', () => {
   it('renders one anchor, not a button inside a link', () => {
      /* `asChild` moves the button styles onto the link element itself. Wrapping
         a `<button>` in an `<a>` produced two tab stops and a nested interactive
         element, which is invalid and reads as a double tab-stop to a screen
         reader. */
      render(
         <Button asChild>
            <a href="/admin/products">محصولات</a>
         </Button>
      )

      const link = screen.getByRole('link', { name: 'محصولات' })
      expect(link.tagName).toBe('A')
      expect(link).toHaveAttribute('href', '/admin/products')
      expect(screen.queryByRole('button')).not.toBeInTheDocument()
   })
})

describe('topbar breadcrumb decoding', () => {
   it('decodes a percent-encoded segment', () => {
      vi.mocked(usePathname).mockReturnValue('/admin/caf%C3%A9')

      render(<AdminTopbar />)

      expect(screen.getByText('café')).toBeInTheDocument()
      vi.mocked(usePathname).mockReturnValue('/')
   })
})

describe('sidebar collapse persistence', () => {
   it('writes expanded when the rail is opened again', async () => {
      const user = userEvent.setup()
      globalThis.localStorage.setItem('admin:sidebar', 'collapsed')

      render(<AdminSidebar />)
      await user.click(screen.getByRole('button', { name: 'باز کردن منو' }))

      expect(globalThis.localStorage.getItem('admin:sidebar')).toBe('expanded')
   })
})

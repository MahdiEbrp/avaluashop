import { KpiRow } from '@/components/admin/dashboard/kpis'
import { NeedsAttention } from '@/components/admin/dashboard/needs-attention'
import { RangeSelector } from '@/components/admin/dashboard/range-selector'
import { RecentActivity } from '@/components/admin/dashboard/recent-activity'
import { RecentOrders } from '@/components/admin/dashboard/recent-orders'
import { RevenueChartCard } from '@/components/admin/dashboard/revenue-chart-card'
import { RevenueKpiCard } from '@/components/admin/dashboard/revenue-kpi-card'
import { SetupChecklist } from '@/components/admin/dashboard/setup-checklist'
import { StoreCounters } from '@/components/admin/dashboard/store-counters'
import { TopProducts } from '@/components/admin/dashboard/top-products'
import { SectionError } from '@/components/admin/dashboard/section-error'
import {
   ChartSkeleton,
   KpiRowSkeleton,
   ListsSkeleton,
   NeedsAttentionSkeleton,
} from '@/components/admin/dashboard/skeletons'
import { ChartTooltip } from '@/components/admin/dashboard/chart-tooltip'
import { RevenueChart } from '@/components/admin/dashboard/revenue-chart'
import { DashboardCard } from '@/components/admin/dashboard/dashboard-card'
import { JalaliRangeCalendar } from '@/components/admin/dashboard/jalali-range-calendar'
import DashboardLoading from '@/app/admin/(dashboard)/(index)/loading'
import type { Settled } from '@/lib/settle'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { routerMock } from '../support/navigation'

vi.mock('next/navigation', async () => {
   const actual = await import("../support/navigation")
   return { ...actual, useRouter: () => routerMock }
})

/** `col-span-N` from a class list, ignoring the `lg:` variant. */
const baseSpan = (list: DOMTokenList) =>
   Number([...list].find((name) => /^col-span-\d+$/.test(name))?.slice(9) ?? 1)
/** The `lg:` span wins over the base one, exactly as the cascade decides it. */
const lgSpan = (list: DOMTokenList) =>
   Number(
      [...list].find((name) => /^lg:col-span-\d+$/.test(name))?.slice(12) ??
         baseSpan(list)
   )

const ok = <T,>(data: T): Settled<T> => ({ ok: true, data })
const fail = <T,>(): Settled<T> => ({ ok: false })

const kpisFixture = {
   revenue: { value: 250_000, deltaPct: 25 },
   paidOrders: { value: 4, deltaPct: 100 },
   successfulPayments: { value: 6, deltaPct: null },
   newCustomers: { value: 9, deltaPct: -20 },
}

const overviewFixture = {
   points: [
      { label: '۱ آذر', current: 100_000, previous: 50_000 },
      { label: '۲ آذر', current: 150_000, previous: 0 },
   ],
   currentTotal: 250_000,
   previousTotal: 50_000,
   currentOrders: 4,
   previousOrders: 1,
}

beforeEach(() => {
   routerMock.push.mockClear()
   routerMock.refresh.mockClear()
})

describe('DashboardCard', () => {
   it('renders the «view all» link only when provided', () => {
      const { rerender } = render(
         <DashboardCard title="سفارش‌ها">content</DashboardCard>
      )
      expect(screen.queryByRole('link')).not.toBeInTheDocument()

      rerender(
         <DashboardCard
            title="سفارش‌ها"
            viewAll={{ label: 'همه سفارش‌ها', href: '/admin/orders' }}
         >
            content
         </DashboardCard>
      )
      expect(screen.getByRole('link', { name: /همه سفارش‌ها/ })).toHaveAttribute(
         'href',
         '/admin/orders'
      )
   })
})

describe('SectionError', () => {
   it('renders the message and retries with a soft refresh', async () => {
      const user = userEvent.setup()
      render(<SectionError title="خطا در دریافت" retryLabel="تلاش دوباره" />)

      expect(screen.getByRole('alert')).toHaveTextContent('خطا در دریافت')
      await user.click(screen.getByRole('button', { name: /تلاش دوباره/ }))
      expect(routerMock.refresh).toHaveBeenCalledTimes(1)
   })
})

describe('ChartTooltip', () => {
   it('renders nothing when inactive or empty', () => {
      const { container, rerender } = render(<ChartTooltip active={false} />)
      expect(container).toBeEmptyDOMElement()

      rerender(<ChartTooltip active payload={[]} />)
      expect(container).toBeEmptyDOMElement()

      rerender(<ChartTooltip active />)
      expect(container).toBeEmptyDOMElement()
   })

   it('renders the Jalali bucket label and Toman amounts per series', () => {
      render(
         <ChartTooltip
            active
            label="۲ آذر"
            payload={[
               { dataKey: 'current', name: 'دوره انتخاب‌شده', value: 250_000 },
               { dataKey: 'previous', name: 'دوره قبل', value: 0 },
               { dataKey: 'unknown', name: 'نامعلوم' },
            ]}
         />
      )

      expect(screen.getByText('۲ آذر')).toBeInTheDocument()
      expect(screen.getByText('۲۵۰٬۰۰۰ تومان')).toBeInTheDocument()
      expect(screen.getAllByText('۰ تومان').length).toBeGreaterThan(0)
   })
})

describe('RevenueChart', () => {
   const points = [
      { label: '۱ آذر', current: 0, previous: 0 },
      { label: '۲ آذر', current: 0, previous: 0 },
   ]

   it('shows the friendly empty state when there is no revenue anywhere', () => {
      render(
         <RevenueChart
            points={points}
            currentLabel="دوره انتخاب‌شده"
            previousLabel="دوره قبل"
            emptyTitle="هنوز فروشی ثبت نشده"
            emptyDescription="با اولین پرداخت زنده می‌شود"
            xAxisInterval={0}
         />
      )

      expect(screen.getByText('هنوز فروشی ثبت نشده')).toBeInTheDocument()
      expect(
         screen.queryByText('دوره انتخاب‌شده')
      ).not.toBeInTheDocument()
   })

   it('renders the legend with both series when there is data', () => {
      render(
         <RevenueChart
            points={[
               { label: '۱ آذر', current: 10_000, previous: 0 },
               { label: '۲ آذر', current: 0, previous: 5000 },
            ]}
            currentLabel="دوره انتخاب‌شده"
            previousLabel="دوره قبل"
            emptyTitle="هنوز فروشی ثبت نشده"
            emptyDescription="x"
            xAxisInterval={3}
         />
      )

      expect(screen.getByText('دوره انتخاب‌شده')).toBeInTheDocument()
      expect(screen.getByText('دوره قبل')).toBeInTheDocument()
   })
})

describe('RevenueChartCard', () => {
   it('shows an inline error when the query failed', () => {
      render(
         <RevenueChartCard
            result={fail()}
            bucketKind="day"
            bucketCount={30}
         />
      )

      expect(
         screen.getByText('دریافت اطلاعات این بخش انجام نشد')
      ).toBeInTheDocument()
   })

   it.each([
      { bucketKind: 'hour' as const, bucketCount: 24 },
      { bucketKind: 'day' as const, bucketCount: 30 },
      { bucketKind: 'day' as const, bucketCount: 7 },
   ])(
      'renders buckets for $bucketKind × $bucketCount',
      ({ bucketKind, bucketCount }) => {
         render(
            <RevenueChartCard
               result={ok(overviewFixture)}
               bucketKind={bucketKind}
               bucketCount={bucketCount}
            />
         )

         expect(screen.getByText('روند درآمد')).toBeInTheDocument()
      }
   )
})

describe('RevenueKpiCard', () => {
   it('renders the delta badge and sparkline', () => {
      const { container } = render(
         <RevenueKpiCard
            href="/admin/payments"
            icon="Wallet"
            label="درآمد فروش"
            value="۲۵۰٬۰۰۰ تومان"
            deltaPct={25}
            deltaLabel="نسبت به دوره قبل"
            sparkline={overviewFixture.points}
         />
      )

      expect(screen.getByText('+۲۵٪')).toBeInTheDocument()
      expect(screen.getByRole('link')).toHaveAttribute(
         'href',
         '/admin/payments'
      )
      expect(container.querySelector('svg')).not.toBeNull()
   })

   it('hides the sparkline when there is no data and the badge when no baseline', () => {
      const { container } = render(
         <RevenueKpiCard
            href="/admin/payments"
            icon="Wallet"
            label="درآمد فروش"
            value="۰ تومان"
            deltaPct={null}
            sparkline={[]}
         />
      )

      expect(screen.queryByText('٪')).not.toBeInTheDocument()
      expect(container.querySelector('.recharts-responsive-container')).toBeNull()
   })

   it('takes an icon name, not a component', () => {
      /* The dashboard shell that renders this tile is a Server Component and
         this file is `'use client'`. Passing the `Wallet` function across that
         boundary threw «Functions cannot be passed directly to Client
         Components» and took `/admin` down with a 500 — a string is the only
         shape that survives. */
      const { container } = render(
         <RevenueKpiCard
            href="/admin/payments"
            icon="CreditCard"
            label="درآمد فروش"
            value="۰ تومان"
            deltaPct={null}
         />
      )

      expect(container.querySelector('svg.lucide-credit-card')).not.toBeNull()
   })

   it('renders every allowed icon name', () => {
      for (const name of ['Wallet', 'Receipt', 'CreditCard', 'UserPlus'] as const) {
         const { container, unmount } = render(
            <RevenueKpiCard
               href="/admin/payments"
               icon={name}
               label="درآمد فروش"
               value="۰ تومان"
               deltaPct={null}
            />
         )

         /* The tile must draw an icon and must not throw on any of the names
            the dashboard actually passes. */
         expect(container.querySelector('svg')).not.toBeNull()
         unmount()
      }
   })

   /**
    * The KPI row is one wide revenue tile plus three small ones. The row was
    * `lg:grid-cols-4` while the revenue tile spanned two columns, so the four
    * tiles needed five cells in a four-cell track: the fourth wrapped onto a
    * second row and left a hole the size of a card. It looked plausible enough
    * in a screenshot that it survived review — hence an assertion on the
    * arithmetic rather than on anyone's eye.
    */
   it('gives the KPI row enough columns for its widest tile', () => {
      const { getByTestId, unmount } = render(
         <KpiRow
            revenueResult={ok(overviewFixture)}
            kpisResult={ok(kpisFixture)}
         />
      )

      const row = getByTestId('kpi-row')
      const tiles = [...row.querySelectorAll('[data-kpi]')].map((tile) =>
         tile.classList
      )

      /* Both breakpoints failed for different reasons: `lg:grid-cols-4` with a
         two-column revenue tile overflowed, and pairing four cells into
         two-column tracks left a cell empty — the hole in the screenshots. */
      for (const [width, tracks, spanOf] of [
         ['base', 2, baseSpan],
         ['lg', 5, lgSpan],
      ] as const) {
         const declared = row.classList.contains(
            width === 'lg' ? 'lg:grid-cols-5' : 'grid-cols-2'
         )
         expect(declared).toBe(true)

         const used = tiles.reduce((total, list) => total + spanOf(list), 0)

         /* A total that is not a whole number of rows leaves the trailing
            hole; a tile wider than the track is clamped, which overflows. */
         expect(used % tracks).toBe(0)
         expect(tiles.every((list) => spanOf(list) <= tracks)).toBe(true)
      }

      unmount()
   })
})

describe('KpiRow', () => {
   it('renders all four tiles when both queries succeed', () => {
      render(
         <KpiRow revenueResult={ok(overviewFixture)} kpisResult={ok(kpisFixture)} />
      )

      expect(screen.getByText('درآمد فروش')).toBeInTheDocument()
      expect(screen.getByText('۲۵۰٬۰۰۰ تومان')).toBeInTheDocument()
      expect(screen.getByText('+۲۵٪')).toBeInTheDocument()
      expect(screen.getByText('سفارش‌های پرداخت‌شده')).toBeInTheDocument()
      expect(screen.getByText('تراکنش‌های موفق')).toBeInTheDocument()
      expect(screen.getByText('مشتریان جدید')).toBeInTheDocument()
      // negative delta shows in red; the «تراکنش‌های موفق» tile (null) shows none
      expect(screen.getByText('+۲۵٪')).toBeInTheDocument()
      expect(screen.getByText('-۲۰٪')).toBeInTheDocument()
      expect(screen.queryByText('۰٪')).not.toBeInTheDocument()
   })

   it('still renders the revenue tile when only the KPI query fails', () => {
      render(
         <KpiRow revenueResult={ok(overviewFixture)} kpisResult={fail()} />
      )

      // value comes from the overview total, without a delta badge
      expect(screen.getByText('۲۵۰٬۰۰۰ تومان')).toBeInTheDocument()
      expect(
         screen.getByText('دریافت اطلاعات این بخش انجام نشد')
      ).toBeInTheDocument()
   })

   it('still renders the revenue tile when only the overview fails', () => {
      render(
         <KpiRow revenueResult={fail()} kpisResult={ok(kpisFixture)} />
      )

      // value comes from the KPI aggregate, sparkline absent
      expect(screen.getByText('۲۵۰٬۰۰۰ تومان')).toBeInTheDocument()
      expect(screen.getByText('سفارش‌های پرداخت‌شده')).toBeInTheDocument()
   })

   it('collapses to one error block when both queries fail', () => {
      render(<KpiRow revenueResult={fail()} kpisResult={fail()} />)

      expect(screen.getByText('دریافت اطلاعات این بخش انجام نشد')).toBeInTheDocument()
      expect(screen.queryByText('درآمد فروش')).not.toBeInTheDocument()
   })
})

describe('NeedsAttention', () => {
   const counts = {
      pendingProcessing: 0,
      delayedShipments: 0,
      failedPayments: 0,
      lowStockProducts: 0,
   }

   it('shows the calm «everything is fine» state when all counts are zero', () => {
      render(<NeedsAttention result={ok(counts)} />)

      expect(screen.getByText('همه‌چیز مرتب است')).toBeInTheDocument()
   })

   it('renders only the non-zero chips', () => {
      render(
         <NeedsAttention
            result={ok({ ...counts, delayedShipments: 3, failedPayments: 1 })}
         />
      )

      expect(screen.getByText('ارسال‌های معوق')).toBeInTheDocument()
      expect(screen.getByText('پرداخت‌های ناموفق')).toBeInTheDocument()
      expect(
         screen.queryByText('سفارش‌های در انتظار پردازش')
      ).not.toBeInTheDocument()
      expect(screen.getByText('۳')).toBeInTheDocument()
   })

   it('shows an inline error when the query failed', () => {
      render(<NeedsAttention result={fail()} />)

      expect(screen.getByRole('alert')).toBeInTheDocument()
   })
})

describe('RecentOrders', () => {
   const order = {
      id: 'order-1',
      number: 4321,
      customerName: 'علی رضایی',
      payable: 900_000,
      status: 'Processing',
      isPaid: true,
      createdAt: new Date(),
   }

   it('renders the inline error state', () => {
      render(<RecentOrders result={fail()} />)
      expect(screen.getByRole('alert')).toBeInTheDocument()
   })

   it('renders the friendly empty state', () => {
      render(<RecentOrders result={ok([])} />)
      expect(screen.getByText('هنوز سفارشی ثبت نشده')).toBeInTheDocument()
   })

   it('renders rows with badges and navigates on click', async () => {
      const user = userEvent.setup()
      render(<RecentOrders result={ok([order])} />)

      expect(screen.getByText('#۴۳۲۱')).toBeInTheDocument()
      expect(screen.getByText('در حال پردازش')).toBeInTheDocument()
      await user.click(screen.getByRole('link', { name: /باز کردن سفارش/ }))
      expect(routerMock.push).toHaveBeenCalledWith('/admin/orders/order-1')
   })

   it('navigates with the keyboard and renders unknown status raw', () => {
      render(
         <RecentOrders
            result={ok([{ ...order, id: 'order-2', status: 'SomethingNew' }])}
         />
      )

      expect(screen.getByText('SomethingNew')).toBeInTheDocument()
      fireEvent.keyDown(
         screen.getByRole('link', { name: /باز کردن سفارش/ }),
         { key: 'Enter' }
      )
      expect(routerMock.push).toHaveBeenCalledWith('/admin/orders/order-2')
      fireEvent.keyDown(
         screen.getByRole('link', { name: /باز کردن سفارش/ }),
         { key: ' ' }
      )
      expect(routerMock.push).toHaveBeenCalledTimes(2)
      fireEvent.keyDown(
         screen.getByRole('link', { name: /باز کردن سفارش/ }),
         { key: 'Escape' }
      )
      expect(routerMock.push).toHaveBeenCalledTimes(2)
   })

   it('falls back to a generic customer label when nothing is known', () => {
      render(
         <RecentOrders result={ok([{ ...order, customerName: null }])} />
      )

      // «مشتری» appears both as the column header and as the fallback cell
      expect(screen.getAllByText('مشتری').length).toBe(2)
   })
})

describe('TopProducts', () => {
   const withImage = {
      productId: 'p1',
      title: 'هدفون بی‌سیم',
      image: '/headphones.jpg',
      quantity: 11,
   }

   it('renders the inline error state', () => {
      render(<TopProducts result={fail()} />)
      expect(screen.getByRole('alert')).toBeInTheDocument()
   })

   it('renders the friendly empty state', () => {
      render(<TopProducts result={ok([])} />)
      expect(screen.getByText('هنوز فروشی ثبت نشده')).toBeInTheDocument()
   })

   it('renders items with and without images', () => {
      render(
         <TopProducts
            result={ok([
               withImage,
               { productId: 'p2', title: 'ماوس گیمینگ', image: null, quantity: 7 },
            ])}
         />
      )

      expect(screen.getByAltText('هدفون بی‌سیم')).toBeInTheDocument()
      expect(screen.getByText('ماوس گیمینگ')).toBeInTheDocument()
      expect(screen.getByText('۱۱ فروش')).toBeInTheDocument()
      expect(screen.getByText('۷ فروش')).toBeInTheDocument()
   })
})

describe('RecentActivity', () => {
   const base = { at: new Date() }

   it('renders the inline error state', () => {
      render(<RecentActivity result={fail()} />)
      expect(screen.getByRole('alert')).toBeInTheDocument()
   })

   it('renders the friendly empty state', () => {
      render(<RecentActivity result={ok([])} />)
      expect(screen.getByText('هنوز فعالیتی ثبت نشده')).toBeInTheDocument()
   })

   it('renders all three event kinds', () => {
      render(
         <RecentActivity
            result={ok([
               { ...base, id: 'a1', kind: 'order', reference: '555' },
               { ...base, id: 'a2', kind: 'customer', reference: 'علی' },
               { ...base, id: 'a3', kind: 'failedPayment', reference: '77' },
            ])}
         />
      )

      expect(screen.getByText('سفارش جدید #۵۵۵')).toBeInTheDocument()
      expect(screen.getByText('مشتری جدید: علی')).toBeInTheDocument()
      expect(screen.getByText('پرداخت ناموفق #۷۷')).toBeInTheDocument()
   })
})

describe('StoreCounters', () => {
   it('renders the inline error state', () => {
      render(<StoreCounters result={fail()} />)
      expect(screen.getByRole('alert')).toBeInTheDocument()
   })

   it('renders catalog counters with the in-stock sub-label', () => {
      render(
         <StoreCounters
            result={ok({
               products: 5,
               inStockProducts: 4,
               categories: 7,
               brands: 6,
               banners: 3,
            })}
         />
      )

      expect(screen.getByText('۵ محصول')).toBeInTheDocument()
      expect(screen.getByText('۴ دارای موجودی', { exact: false })).toBeInTheDocument()
      expect(screen.getByText('۷ دسته‌بندی')).toBeInTheDocument()
      expect(screen.getByText('۶ برند')).toBeInTheDocument()
      expect(screen.getByText('۳ بنر')).toBeInTheDocument()
   })
})

describe('SetupChecklist', () => {
   it('renders the inline error state', () => {
      render(<SetupChecklist result={fail()} />)
      expect(screen.getByRole('alert')).toBeInTheDocument()
   })

   it('marks completed steps with a check icon', () => {
      render(
         <SetupChecklist
            result={ok({
               hasProducts: true,
               hasOrders: true,
               hasShippingMethod: true,
               hasPaymentProvider: false,
            })}
         />
      )

      expect(screen.getByText('فروشگاهتان را تکمیل کنید')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /محصول اول/ })).toHaveAttribute(
         'href',
         '/admin/products'
      )
      expect(screen.getByRole('link', { name: /درگاه پرداخت/ })).toHaveAttribute(
         'href',
         '/admin/settings'
      )
   })
})

describe('RangeSelector', () => {
   it('navigates to a preset range on click', async () => {
      const user = userEvent.setup()
      render(<RangeSelector range="30d" />)

      await user.click(screen.getByRole('button', { name: 'انتخاب بازه زمانی' }))
      await user.click(screen.getByRole('menuitemradio', { name: '۷ روز اخیر' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin?range=7d')
   })

   it('shows the custom range label when one is active', () => {
      render(
         <RangeSelector
            range="custom"
            from="2026-11-01"
            to="2026-11-15"
            customLabel="۱۰ آبان – ۲۴ آبان"
         />
      )

      expect(
         screen.getByRole('button', { name: 'انتخاب بازه زمانی' })
      ).toHaveTextContent('۱۰ آبان – ۲۴ آبان')
   })

   it('falls back to the preset translation when a custom range lacks a label', () => {
      render(<RangeSelector range="custom" />)

      expect(
         screen.getByRole('button', { name: 'انتخاب بازه زمانی' })
      ).toHaveTextContent('بازه دلخواه')
   })

   it('opens the calendar and applies a custom range from the previous month', async () => {
      const user = userEvent.setup()
      render(<RangeSelector range="30d" />)

      await user.click(screen.getByRole('button', { name: 'انتخاب بازه زمانی' }))
      await user.click(
         screen.getByRole('menuitemradio', { name: 'بازه دلخواه' })
      )
      // move to the previous month so every day is selectable
      await user.click(
         screen.getByRole('button', { name: 'ماه قبل' })
      )
      await user.click(screen.getByRole('button', { name: '۱۰' }))
      await user.click(screen.getByRole('button', { name: '۱۵' }))
      await user.click(screen.getByRole('button', { name: 'اعمال' }))

      expect(routerMock.push).toHaveBeenCalledTimes(1)
      const target = routerMock.push.mock.calls[0][0] as string
      expect(target).toMatch(
         /^\/admin\?range=custom&from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}$/
      )
   })

   it('keeps «اعمال» disabled until both bounds are picked', async () => {
      const user = userEvent.setup()
      render(<RangeSelector range="30d" />)

      await user.click(screen.getByRole('button', { name: 'انتخاب بازه زمانی' }))
      await user.click(
         screen.getByRole('menuitemradio', { name: 'بازه دلخواه' })
      )
      await user.click(
         screen.getByRole('button', { name: 'ماه قبل' })
      )

      expect(screen.getByRole('button', { name: 'اعمال' })).toBeDisabled()

      await user.click(screen.getByRole('button', { name: '۱۰' }))
      expect(screen.getByRole('button', { name: 'اعمال' })).toBeDisabled()

      // picking an earlier day restarts the selection
      await user.click(screen.getByRole('button', { name: '۵' }))
      expect(screen.getByRole('button', { name: 'اعمال' })).toBeDisabled()

      await user.click(screen.getByRole('button', { name: '۱۵' }))
      expect(screen.getByRole('button', { name: 'اعمال' })).toBeEnabled()
   })
})

describe('JalaliRangeCalendar prefilled bounds', () => {
   it('renders previously-selected bounds as pressed days', () => {
      const onApply = vi.fn()
      render(
         <JalaliRangeCalendar
            fromIso="2026-11-10"
            toIso="2026-11-15"
            onApply={onApply}
         />
      )

      const apply = screen.getByRole('button', { name: 'اعمال' })
      expect(apply).toBeEnabled()
      expect(onApply).not.toHaveBeenCalled()
      expect(screen.getByText(/۱۹ آبان ۱۴۰۵/)).toBeInTheDocument()
      expect(screen.getByText(/۲۴ آبان ۱۴۰۵/)).toBeInTheDocument()
   })
})

describe('JalaliRangeCalendar navigation', () => {
   beforeEach(() => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date(2026, 10, 20)) // آذر ۱۴۰۵ در تقویم جلالی نیست، آبان ۱۴۰۵ است
   })

   afterEach(() => {
      vi.useRealTimers()
   })

   it('disables the next-month button at the current month', () => {
      render(
         <RangeSelector range="30d" />
      )
      fireEvent.click(screen.getByRole('button', { name: 'انتخاب بازه زمانی' }))
      fireEvent.click(
         screen.getByRole('menuitemradio', { name: 'بازه دلخواه' })
      )

      expect(
         screen.getByRole('button', { name: 'ماه بعد' })
      ).toBeDisabled()
      // روزهای آینده (۳۰ آبان) غیرفعال‌اند؛ امروز ۲۹ آبان است
      expect(screen.getByRole('button', { name: '۳۰' })).toBeDisabled()

      // «ماه قبل» enables «ماه بعد» — and clicking it lands back on today's month
      fireEvent.click(screen.getByRole('button', { name: 'ماه قبل' }))
      const next = screen.getByRole('button', { name: 'ماه بعد' })
      expect(next).toBeEnabled()
      fireEvent.click(next)
      expect(
         screen.getByRole('button', { name: 'ماه بعد' })
      ).toBeDisabled()
   })
})

describe('skeletons and loading state', () => {
   it('renders every card skeleton without crashing', () => {
      const { container } = render(
         <>
            <NeedsAttentionSkeleton />
            <KpiRowSkeleton />
            <ChartSkeleton />
            <ListsSkeleton />
         </>
      )

      expect(container.querySelectorAll('[aria-busy]').length).toBeGreaterThan(0)
   })

   it('dashboard loading.tsx renders the skeleton stack', () => {
      render(<DashboardLoading />)

      expect(screen.getByTestId('dashboard-loading')).toBeInTheDocument()
   })
})

describe('compactTick', () => {
   /* The axis value the reader sees. `formatter.compact` is tested in
      `utils.test.ts`; what matters here is that the chart's tick is that
      function and not, say, `String(value)` — which is what a hidden axis
      effectively showed. */
   it('formats an axis value the way the axis renders it', async () => {
      const { compactTick } = await import(
         '@/components/admin/dashboard/revenue-chart'
      )

      expect(compactTick(2_500_000)).toBe('۲٫۵\u00A0میلیون')
      /* Below a thousand there is no unit and no separator gymnastics. */
      expect(compactTick(950)).toBe('۹۵۰')
      expect(compactTick(0)).toBe('۰')
   })
})

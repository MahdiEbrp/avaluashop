import { getAdminDashboardStats } from '@/actions/get-admin-dashboard-stats'
import { KpiCard, type KpiTone } from '@/components/admin/kpi-card'
import { Heading } from '@/components/admin/ui/heading'
import { Separator } from '@/components/admin/ui/separator'
import { formatter } from '@/lib/utils'
import {
   ArrowLeft,
   CreditCard,
   Image,
   Layers,
   Package,
   Percent,
   Settings,
   ShoppingCart,
   Tag,
   Truck,
   Users,
   Wallet,
   type LucideIcon,
} from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import Link from 'next/link'

export const dynamic = 'force-dynamic'

const fmt = (value: number) => new Intl.NumberFormat('fa-IR').format(value)

type KpiKey =
   | 'revenue'
   | 'orders'
   | 'products'
   | 'payments'
   | 'categories'
   | 'brands'
   | 'users'
   | 'banners'
   | 'codes'
   | 'shipping'

type ActionKey =
   | 'orders'
   | 'payments'
   | 'products'
   | 'categories'
   | 'brands'
   | 'users'
   | 'banners'
   | 'codes'
   | 'shipping'

interface KpiDefinition {
   key: KpiKey
   href: string
   actionKey: ActionKey
   icon: LucideIcon
   tone: KpiTone
}

const KPIS: KpiDefinition[] = [
   {
      key: 'revenue',
      href: '/admin/orders',
      actionKey: 'orders',
      icon: Wallet,
      tone: 'emerald',
   },
   {
      key: 'orders',
      href: '/admin/orders',
      actionKey: 'orders',
      icon: ShoppingCart,
      tone: 'blue',
   },
   {
      key: 'products',
      href: '/admin/products',
      actionKey: 'products',
      icon: Package,
      tone: 'violet',
   },
   {
      key: 'payments',
      href: '/admin/payments',
      actionKey: 'payments',
      icon: CreditCard,
      tone: 'cyan',
   },
   {
      key: 'categories',
      href: '/admin/categories',
      actionKey: 'categories',
      icon: Layers,
      tone: 'amber',
   },
   {
      key: 'brands',
      href: '/admin/brands',
      actionKey: 'brands',
      icon: Tag,
      tone: 'slate',
   },
   {
      key: 'users',
      href: '/admin/users',
      actionKey: 'users',
      icon: Users,
      tone: 'indigo',
   },
   {
      key: 'banners',
      href: '/admin/banners',
      actionKey: 'banners',
      icon: Image,
      tone: 'rose',
   },
   {
      key: 'codes',
      href: '/admin/codes',
      actionKey: 'codes',
      icon: Percent,
      tone: 'orange',
   },
   {
      key: 'shipping',
      href: '/admin/shipping',
      actionKey: 'shipping',
      icon: Truck,
      tone: 'teal',
   },
]

export default async function DashboardPage() {
   const [t, stats] = await Promise.all([
      getTranslations('adminDashboard'),
      getAdminDashboardStats(),
   ])

   const vsLastMonth = t('vsLastMonth')

   const values: Record<KpiKey, {
      label: string
      value: string
      sub?: string
      deltaPct: number | null
   }> = {
      revenue: {
         label: t('kpis.revenue'),
         value: formatter.format(Math.round(stats.revenue.value)),
         deltaPct: stats.revenue.deltaPct,
      },
      orders: {
         label: t('kpis.paidOrders'),
         value: fmt(stats.paidOrders.value),
         deltaPct: stats.paidOrders.deltaPct,
      },
      products: {
         label: t('kpis.products'),
         value: fmt(stats.products.value),
         sub: t('kpis.inStock', { count: fmt(stats.inStockProducts) }),
         deltaPct: stats.products.deltaPct,
      },
      payments: {
         label: t('kpis.payments'),
         value: fmt(stats.successfulPayments.value),
         deltaPct: stats.successfulPayments.deltaPct,
      },
      categories: {
         label: t('kpis.categories'),
         value: fmt(stats.categories.value),
         deltaPct: stats.categories.deltaPct,
      },
      brands: {
         label: t('kpis.brands'),
         value: fmt(stats.brands.value),
         deltaPct: stats.brands.deltaPct,
      },
      users: {
         label: t('kpis.customers'),
         value: fmt(stats.customers.value),
         deltaPct: stats.customers.deltaPct,
      },
      banners: {
         label: t('kpis.banners'),
         value: fmt(stats.banners.value),
         deltaPct: stats.banners.deltaPct,
      },
      codes: {
         label: t('kpis.codes'),
         value: fmt(stats.activeDiscountCodes.value),
         deltaPct: stats.activeDiscountCodes.deltaPct,
      },
      shipping: {
         label: t('kpis.shipping'),
         value: fmt(stats.activeShippingMethods.value),
         deltaPct: stats.activeShippingMethods.deltaPct,
      },
   }

   return (
      <div className="flex-col">
         <div className="flex-1 space-y-4 pt-4 sm:pt-6">
            <Heading title={t('title')} description={t('description')} />
            <Separator />
            <h2 className="text-base font-semibold sm:text-lg">
               {t('sectionsOverview')}
            </h2>
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
               {KPIS.map(({ key, href, actionKey, icon, tone }) => {
                  const kpi = values[key]
                  return (
                     <KpiCard
                        key={key}
                        icon={icon}
                        tone={tone}
                        label={kpi.label}
                        value={kpi.value}
                        sub={kpi.sub}
                        deltaPct={kpi.deltaPct}
                        deltaLabel={vsLastMonth}
                        actionHref={href}
                        actionLabel={t(`actions.${actionKey}`)}
                     />
                  )
               })}
            </div>
            <Link
               href="/admin/settings"
               className="kpi-card group flex items-center justify-between gap-4 rounded-2xl border border-border bg-card p-4 text-card-foreground transition-all"
            >
               <span className="flex items-center gap-3">
                  <span className="grid h-11 w-11 place-items-center rounded-xl bg-slate-500/10 text-slate-600">
                     <Settings className="h-6 w-6" aria-hidden />
                  </span>
                  <span>
                     <span className="block text-sm font-bold">
                        {t('actions.settings')}
                     </span>
                     <span className="mt-0.5 block text-xs text-muted-foreground">
                        {t('settingsDescription')}
                     </span>
                  </span>
               </span>
               <ArrowLeft
                  className="h-5 w-5 text-muted-foreground transition-all group-hover:-translate-x-1 group-hover:text-foreground"
                  aria-hidden
               />
            </Link>
         </div>
      </div>
   )
}

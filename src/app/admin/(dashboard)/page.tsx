import { getAdminDashboardStats } from '@/actions/get-admin-dashboard-stats'
import { Heading } from '@/components/admin/ui/heading'
import { Separator } from '@/components/admin/ui/separator'
import { formatter } from '@/lib/utils'
import {
   ArrowLeft,
   Check,
   CreditCard,
   Image,
   Layers,
   type LucideIcon,
   Package,
   Percent,
   Settings,
   ShoppingCart,
   Tag,
   Truck,
   Users,
} from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import Link from 'next/link'

export const dynamic = 'force-dynamic'

const fmt = (value: number) => new Intl.NumberFormat('fa-IR').format(value)

type CardKey =
   | 'products'
   | 'orders'
   | 'payments'
   | 'categories'
   | 'brands'
   | 'users'
   | 'banners'
   | 'codes'
   | 'shipping'
   | 'settings'

interface DashboardCard {
   key: CardKey
   href: string
   icon: LucideIcon
   stats: { value: string; label: string }[]
}

export default async function DashboardPage() {
   const [t, stats] = await Promise.all([
      getTranslations('adminDashboard'),
      getAdminDashboardStats(),
   ])

   const cards: DashboardCard[] = [
      {
         key: 'products',
         href: '/admin/products',
         icon: Package,
         stats: [
            { value: fmt(stats.products), label: t('stats.products') },
            { value: fmt(stats.inStockProducts), label: t('stats.inStock') },
         ],
      },
      {
         key: 'orders',
         href: '/admin/orders',
         icon: ShoppingCart,
         stats: [
            { value: fmt(stats.paidOrders), label: t('stats.paidOrders') },
            {
               value: formatter.format(Math.round(stats.revenue)),
               label: t('stats.revenue'),
            },
         ],
      },
      {
         key: 'payments',
         href: '/admin/payments',
         icon: CreditCard,
         stats: [
            {
               value: fmt(stats.successfulPayments),
               label: t('stats.payments'),
            },
         ],
      },
      {
         key: 'categories',
         href: '/admin/categories',
         icon: Layers,
         stats: [
            { value: fmt(stats.categories), label: t('stats.categories') },
         ],
      },
      {
         key: 'brands',
         href: '/admin/brands',
         icon: Tag,
         stats: [{ value: fmt(stats.brands), label: t('stats.brands') }],
      },
      {
         key: 'users',
         href: '/admin/users',
         icon: Users,
         stats: [{ value: fmt(stats.customers), label: t('stats.customers') }],
      },
      {
         key: 'banners',
         href: '/admin/banners',
         icon: Image,
         stats: [{ value: fmt(stats.banners), label: t('stats.banners') }],
      },
      {
         key: 'codes',
         href: '/admin/codes',
         icon: Percent,
         stats: [
            { value: fmt(stats.activeDiscountCodes), label: t('stats.codes') },
         ],
      },
      {
         key: 'shipping',
         href: '/admin/shipping',
         icon: Truck,
         stats: [
            {
               value: fmt(stats.activeShippingMethods),
               label: t('stats.shipping'),
            },
         ],
      },
      {
         key: 'settings',
         href: '/admin/settings',
         icon: Settings,
         stats: [],
      },
   ]

   return (
      <div className="flex-col">
         <div className="flex-1 space-y-4 pt-4 sm:pt-6">
            <Heading title={t('title')} description={t('description')} />
            <Separator />
            <h2 className="text-base font-semibold sm:text-lg">
               {t('sectionsOverview')}
            </h2>
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
               {cards.map((card) => {
                  const Icon = card.icon
                  return (
                     <Link
                        key={card.key}
                        href={card.href}
                        className="group flex h-full flex-col rounded-lg border bg-muted-foreground/5 p-4 text-card-foreground shadow-sm transition-all hover:border-primary/50 hover:shadow-md sm:p-5"
                     >
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary sm:h-11 sm:w-11">
                           <Icon
                              className="h-5 w-5 sm:h-6 sm:w-6"
                              aria-hidden
                           />
                        </div>
                        <h3 className="mt-3 text-base font-semibold">
                           {t(`cards.${card.key}.title`)}
                        </h3>
                        <p className="mt-1 text-xs leading-6 text-muted-foreground">
                           {t(`cards.${card.key}.description`)}
                        </p>
                        <ul className="mt-3 space-y-1.5">
                           {([1, 2, 3] as const).map((feature) => (
                              <li
                                 key={feature}
                                 className="flex items-center gap-1.5 text-xs text-muted-foreground"
                              >
                                 <Check
                                    className="h-3.5 w-3.5 shrink-0 text-primary"
                                    aria-hidden
                                 />
                                 {t(`cards.${card.key}.feature${feature}`)}
                              </li>
                           ))}
                        </ul>
                        <div className="mt-auto flex items-end justify-between gap-3 border-t pt-3">
                           <div className="flex flex-wrap gap-x-4 gap-y-2 sm:gap-x-5">
                              {card.stats.map((stat) => (
                                 <div key={stat.label}>
                                    <p className="break-words text-base font-bold leading-6 sm:text-lg">
                                       {stat.value}
                                    </p>
                                    <p className="text-xs leading-4 text-muted-foreground">
                                       {stat.label}
                                    </p>
                                 </div>
                              ))}
                           </div>
                           <ArrowLeft
                              className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-x-1"
                              aria-hidden
                           />
                        </div>
                     </Link>
                  )
               })}
            </div>
         </div>
      </div>
   )
}

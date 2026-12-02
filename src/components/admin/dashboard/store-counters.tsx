import type { StoreCounters as Counters } from '@/actions/get-admin-dashboard-overview'
import { SectionError } from '@/components/admin/dashboard/section-error'
import { toFaDigits } from '@/lib/dashboard-range'
import type { Settled } from '@/lib/settle'
import { Image, Layers, Package, Store, Tag } from 'lucide-react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'

/**
 * «موجودی فروشگاه»: the catalog counters that used to pollute the KPI row,
 * compacted into one quiet strip at the bottom of the page.
 */
export const StoreCounters = ({
   result,
}: Readonly<{ result: Settled<Counters> }>) => {
   const t = useTranslations('adminDashboard.counters')
   const tErrors = useTranslations('adminDashboard.errors')

   if (!result.ok) {
      return (
         <div className="rounded-md border border-border bg-card px-4 py-2.5">
            <SectionError
               title={tErrors('section')}
               retryLabel={tErrors('retry')}
            />
         </div>
      )
   }

   const counters = result.data
   const items = [
      {
         href: '/admin/products',
         icon: Package,
         value: `${toFaDigits(counters.products)} ${t('products')}`,
         sub: t('inStock', { count: toFaDigits(counters.inStockProducts) }),
      },
      {
         href: '/admin/categories',
         icon: Layers,
         value: `${toFaDigits(counters.categories)} ${t('categories')}`,
      },
      {
         href: '/admin/brands',
         icon: Tag,
         value: `${toFaDigits(counters.brands)} ${t('brands')}`,
      },
      {
         href: '/admin/banners',
         icon: Image,
         value: `${toFaDigits(counters.banners)} ${t('banners')}`,
      },
   ]

   return (
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-md border border-border bg-card px-4 py-3">
         <span className="inline-flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <Store className="h-4 w-4" aria-hidden />
            {t('title')}
         </span>
         {items.map(({ href, icon: Icon, value, sub }) => (
            <Link
               key={href}
               href={href}
               className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground"
            >
               <Icon className="h-4 w-4" aria-hidden />
               <span className="font-semibold tabular-nums text-foreground">
                  {value}
               </span>
               {sub ? <span className="text-xs">({sub})</span> : null}
            </Link>
         ))}
      </div>
   )
}

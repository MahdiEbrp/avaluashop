import type { TopProduct } from '@/actions/get-admin-dashboard-overview'
import { DashboardCard } from '@/components/admin/dashboard/dashboard-card'
import { SectionError } from '@/components/admin/dashboard/section-error'
import { toFaDigits } from '@/lib/dashboard-range'
import type { Settled } from '@/lib/settle'
import { Package } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'
import Image from 'next/image'
import Link from 'next/link'

/** «پرفروش‌ترین محصولات» for the selected window (paid orders only). */
export const TopProducts = ({
   result,
}: Readonly<{ result: Settled<TopProduct[]> }>) => {
   const t = useTranslations('adminDashboard.products')
   const tErrors = useTranslations('adminDashboard.errors')

   let body: ReactNode
   if (!result.ok) {
      body = (
         <SectionError
            title={tErrors('section')}
            retryLabel={tErrors('retry')}
         />
      )
   } else if (result.data.length === 0) {
      body = (
         <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
            <Package
               className="h-7 w-7 text-muted-foreground/50"
               aria-hidden
            />
            <p className="text-sm font-semibold">{t('empty')}</p>
            <p className="max-w-64 text-xs leading-6 text-muted-foreground">
               {t('emptyDesc')}
            </p>
         </div>
      )
   } else {
      body = (
         <ol className="divide-y divide-border/60">
            {result.data.map((product) => (
               <li key={product.productId}>
                  <Link
                     href={`/admin/products/${product.productId}`}
                     className="flex items-center gap-3 py-2.5 transition-colors duration-150 hover:bg-muted/50"
                  >
                     {product.image ? (
                        <Image
                           src={product.image}
                           alt={product.title}
                           width={48}
                           height={48}
                           unoptimized
                           className="h-12 w-12 shrink-0 rounded-md border border-border object-cover"
                        />
                     ) : (
                        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-md border border-border bg-muted">
                           <Package
                              className="h-5 w-5 text-muted-foreground"
                              aria-hidden
                           />
                        </span>
                     )}
                     <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                           {product.title}
                        </span>
                        <span className="mt-0.5 block text-xs tabular-nums text-muted-foreground">
                           {t('salesCount', {
                              count: toFaDigits(product.quantity),
                           })}
                        </span>
                     </span>
                  </Link>
               </li>
            ))}
         </ol>
      )
   }

   return (
      <DashboardCard title={t('title')} className="lg:col-span-2">
         {body}
      </DashboardCard>
   )
}

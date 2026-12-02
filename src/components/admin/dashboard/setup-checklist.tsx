import type { SetupStatus } from '@/actions/get-admin-dashboard-overview'
import { SectionError } from '@/components/admin/dashboard/section-error'
import { cn } from '@/lib/utils'
import type { Settled } from '@/lib/settle'
import { ArrowLeft, CheckCircle2, Circle, Rocket } from 'lucide-react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'

/**
 * «فروشگاه تازه» state: instead of zeros everywhere, a friendly three-step
 * setup checklist. Each step links to where it gets done.
 */
export const SetupChecklist = ({
   result,
}: Readonly<{ result: Settled<SetupStatus> }>) => {
   const t = useTranslations('adminDashboard.setup')
   const tErrors = useTranslations('adminDashboard.errors')

   if (!result.ok) {
      return (
         <div className="rounded-md border border-border bg-card p-6">
            <SectionError
               title={tErrors('section')}
               retryLabel={tErrors('retry')}
            />
         </div>
      )
   }

   const steps = [
      {
         done: result.data.hasProducts,
         href: '/admin/products',
         label: t('product'),
      },
      {
         done: result.data.hasShippingMethod,
         href: '/admin/shipping',
         label: t('shipping'),
      },
      {
         done: result.data.hasPaymentProvider,
         href: '/admin/settings',
         label: t('payment'),
      },
   ]

   return (
      <section className="animate-card-in rounded-md border border-border bg-card p-6">
         <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-md bg-muted text-muted-foreground">
               <Rocket className="h-6 w-6" aria-hidden />
            </span>
            <div>
               <h2 className="text-lg font-semibold">{t('title')}</h2>
               <p className="text-sm text-muted-foreground">
                  {t('description')}
               </p>
            </div>
         </div>
         <ol className="mt-5 grid gap-3 md:grid-cols-3">
            {steps.map(({ done, href, label }) => (
               <li key={href}>
                  <Link
                     href={href}
                     className={cn(
                        'flex h-full items-start gap-3 rounded-md border border-border p-4 transition-all duration-200',
                        'hover:border-foreground/25 hover:shadow-sm'
                     )}
                  >
                     {done ? (
                        <CheckCircle2
                           className="mt-0.5 h-5 w-5 shrink-0 text-foreground"
                           aria-hidden
                        />
                     ) : (
                        <Circle
                           className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground"
                           aria-hidden
                        />
                     )}
                     <span className="min-w-0 flex-1 text-sm leading-6">
                        {label}
                     </span>
                     <ArrowLeft
                        className="mt-1 h-4 w-4 shrink-0 text-muted-foreground"
                        aria-hidden
                     />
                  </Link>
               </li>
            ))}
         </ol>
      </section>
   )
}

import { cn } from '@/lib/utils'
import { ChevronLeftIcon } from 'lucide-react'
import Link from 'next/link'

/**
 * Digikala-style section header: bold title (+ optional subtitle) with an
 * optional "مشاهده همه" link at the far edge. Purely presentational.
 */
export function SectionHeader({
   title,
   subtitle,
   actionLabel,
   actionHref,
   icon,
   className,
}: Readonly<{
   title: string
   subtitle?: string
   /** When both are set, a link renders at the opposite edge. */
   actionLabel?: string
   actionHref?: string
   /** Optional leading icon inside a tinted circle. */
   icon?: React.ReactNode
   className?: string
}>) {
   return (
      <div className={cn('mb-4 flex items-center justify-between gap-3', className)}>
         <div className="flex min-w-0 items-center gap-2">
            {icon ? (
               <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-digikala-soft text-digikala">
                  {icon}
               </span>
            ) : null}
            <div className="min-w-0">
               <h2 className="text-base font-bold text-foreground md:text-xl">
                  {title}
               </h2>
               {subtitle ? (
                  <p className="mt-0.5 text-xs text-muted-foreground">
                     {subtitle}
                  </p>
               ) : null}
            </div>
         </div>
         {actionLabel && actionHref ? (
            <Link
               href={actionHref}
               className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-digikala transition-colors hover:text-crimson md:text-sm"
            >
               {actionLabel}
               <ChevronLeftIcon className="h-4 w-4" aria-hidden="true" />
            </Link>
         ) : null}
      </div>
   )
}

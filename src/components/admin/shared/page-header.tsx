import { cn } from '@/lib/utils'
import { ArrowRightIcon } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'

interface AdminPageHeaderProps {
   title: string
   description?: string
   /** When set, renders a back link above the title. Never relies on browser history. */
   backHref?: string
   backLabel?: string
   /** Primary actions rendered at the inline-end edge of the header. */
   actions?: ReactNode
   className?: string
}

/**
 * Standard admin page header: optional deterministic back link, title,
 * description and an action slot. RTL-aware — the back arrow points right.
 */
export function AdminPageHeader({
   title,
   description,
   backHref,
   backLabel,
   actions,
   className,
}: Readonly<AdminPageHeaderProps>) {
   return (
      <div className={cn('space-y-2', className)}>
         {backHref ? (
            <Link
               href={backHref}
               className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-foreground"
            >
               <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
               {backLabel}
            </Link>
         ) : null}
         <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
               <h2 className="text-xl font-bold tracking-tight text-balance sm:text-2xl">
                  {title}
               </h2>
               {description ? (
                  <p className="mt-0.5 text-xs leading-6 text-muted-foreground">{description}</p>
               ) : null}
            </div>
            {actions ? (
               <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
            ) : null}
         </div>
      </div>
   )
}

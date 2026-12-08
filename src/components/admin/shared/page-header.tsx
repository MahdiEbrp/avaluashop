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
   /** Rendered between the title block and the actions (tabs, filters). */
   children?: ReactNode
}

/**
 * The one page header. There used to be three styles — `Heading`, this one and
 * a hand-rolled `<h2>` in a dozen pages — which is why no two admin screens
 * agreed on a title size.
 *
 * `h1` is 24px semibold, the description is 13px grey, and the action slot
 * sits at the inline-end edge. Exactly one `h1` per page: this is it.
 */
export function AdminPageHeader({
   title,
   description,
   backHref,
   backLabel,
   actions,
   className,
   children,
}: Readonly<AdminPageHeaderProps>) {
   return (
      <div className={cn('flex flex-col gap-4', className)}>
         {backHref ? (
            <Link
               href={backHref}
               className="inline-flex w-fit items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
               <ArrowRightIcon className="size-4" aria-hidden="true" />
               {backLabel}
            </Link>
         ) : null}
         <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
               <h1 className="text-2xl font-semibold text-balance text-foreground">
                  {title}
               </h1>
               {description ? (
                  <p className="mt-1 max-w-2xl text-xs text-muted-foreground">
                     {description}
                  </p>
               ) : null}
            </div>
            {actions ? (
               /* No `shrink-0`: with two buttons this row is wider than the
                  title on a phone, and refusing to shrink pushed «افزودن محصول
                  جدید» past the edge of the viewport where it was clipped and
                  unreachable. `w-full sm:w-auto` gives it its own line below the
                  title at 375px instead of fighting it for the same one. */
               <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                  {actions}
               </div>
            ) : null}
         </div>
         {children}
      </div>
   )
}

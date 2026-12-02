import { cn } from '@/lib/utils'
import { HelpCircleIcon, MessageCircleQuestionIcon } from 'lucide-react'
import Link from 'next/link'

/**
 * «پرسش و پاسخ» — the honest empty state: the store has no Q&A backend yet,
 * so buyers are routed to the contact channel instead of a fake composer.
 * When a Q&A model ships, rows render above the CTA automatically.
 */
export function ProductQASection({
   title,
   emptyTitle,
   emptyDescription,
   askLabel,
   contactHref,
   className,
}: Readonly<{
   title: string
   emptyTitle: string
   emptyDescription: string
   askLabel: string
   contactHref: string
   className?: string
}>) {
   return (
      <section
         id="qa"
         aria-label={title}
         className={cn(
            'scroll-mt-28 rounded-2xl border border-border bg-card p-4 md:p-6',
            className
         )}
      >
         <h2 className="flex items-center gap-2 text-sm font-bold text-foreground md:text-base">
            <MessageCircleQuestionIcon
               className="h-5 w-5 text-digikala"
               aria-hidden="true"
            />
            {title}
         </h2>
         <div className="mt-4 flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-4 py-8 text-center">
            <HelpCircleIcon
               className="h-8 w-8 text-muted-foreground/60"
               aria-hidden="true"
            />
            <p className="text-sm font-semibold text-foreground">{emptyTitle}</p>
            <p className="max-w-md text-xs leading-6 text-muted-foreground">
               {emptyDescription}
            </p>
            <Link
               href={contactHref}
               className="mt-2 inline-flex h-10 items-center rounded-lg border border-digikala px-4 text-xs font-bold text-digikala transition hover:bg-digikala-soft"
            >
               {askLabel}
            </Link>
         </div>
      </section>
   )
}

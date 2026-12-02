import { cn } from '@/lib/utils'
import type { ExpertReview } from '@/types/product'
import { CheckIcon, SparklesIcon, XIcon } from 'lucide-react'

const faDigits = new Intl.NumberFormat('fa-IR', {
   minimumFractionDigits: 1,
   maximumFractionDigits: 1,
})

/**
 * «نقد و بررسی تخصصی» — editorial analysis with a score, strengths and
 * weaknesses. Renders nothing when the product has no editorial review,
 * which is the honest default for an automated catalog.
 */
export function ExpertReviewSection({
   review,
   title,
   prosLabel,
   consLabel,
   verdictLabel,
   className,
}: Readonly<{
   review: ExpertReview | null | undefined
   title: string
   prosLabel: string
   consLabel: string
   verdictLabel: string
   className?: string
}>) {
   if (!review) return null

   return (
      <section
         id="expert"
         aria-label={title}
         className={cn(
            'scroll-mt-28 rounded-2xl border border-border bg-card p-4 md:p-6',
            className
         )}
      >
         <div className="flex flex-wrap items-center gap-4 border-b border-border pb-4">
            <span
               aria-hidden="true"
               className="flex h-16 w-16 flex-col items-center justify-center rounded-2xl bg-digikala-soft text-digikala"
            >
               <span className="text-xl font-black leading-none tabular-nums">
                  {faDigits.format(Math.min(10, Math.max(0, review.score)))}
               </span>
               <span className="text-[9px] font-medium">از ۱۰</span>
            </span>
            <div className="min-w-0 flex-1">
               <h2 className="flex items-center gap-1.5 text-sm font-bold text-foreground md:text-base">
                  <SparklesIcon className="h-4 w-4 text-digikala" aria-hidden="true" />
                  {title}
               </h2>
               <p className="mt-1 text-xs leading-6 text-muted-foreground">
                  {review.summary}
               </p>
               {review.author ? (
                  <p className="mt-1 text-[10px] text-muted-foreground">
                     {review.author}
                  </p>
               ) : null}
            </div>
         </div>

         <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
               <h3 className="mb-2 text-xs font-bold text-success">
                  {prosLabel}
               </h3>
               <ul className="flex flex-col gap-1.5">
                  {review.pros.map((pro) => (
                     <li
                        key={pro}
                        className="flex items-start gap-1.5 text-xs leading-6 text-foreground"
                     >
                        <CheckIcon
                           className="mt-1 h-3.5 w-3.5 shrink-0 text-success"
                           aria-hidden="true"
                        />
                        {pro}
                     </li>
                  ))}
               </ul>
            </div>
            <div>
               <h3 className="mb-2 text-xs font-bold text-crimson">
                  {consLabel}
               </h3>
               <ul className="flex flex-col gap-1.5">
                  {review.cons.map((con) => (
                     <li
                        key={con}
                        className="flex items-start gap-1.5 text-xs leading-6 text-foreground"
                     >
                        <XIcon
                           className="mt-1 h-3.5 w-3.5 shrink-0 text-crimson"
                           aria-hidden="true"
                        />
                        {con}
                     </li>
                  ))}
               </ul>
            </div>
         </div>

         <div className="mt-4 rounded-xl bg-secondary/70 p-3 text-xs leading-6 text-foreground">
            <span className="font-bold">{verdictLabel}: </span>
            {review.verdict}
         </div>
      </section>
   )
}

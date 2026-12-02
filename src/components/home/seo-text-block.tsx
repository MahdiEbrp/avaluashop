import { cn } from '@/lib/utils'
import type { SeoTextContent } from '@/types/home'
import { ExpandableText } from './expandable-text'

/**
 * The SEO under-fold block: a keyword-rich heading + body, clamped behind
 * the expand toggle. Server-rendered — the copy is indexable either way.
 */
export function SeoTextBlock({
   content,
   expandLabel,
   collapseLabel,
   className,
}: Readonly<{
   content: SeoTextContent
   expandLabel: string
   collapseLabel: string
   className?: string
}>) {
   return (
      <section
         aria-label={content.title}
         className={cn(
            'rounded-2xl border border-border bg-card p-4 md:p-6',
            className
         )}
      >
         <h2 className="text-sm font-bold text-foreground md:text-base">
            {content.title}
         </h2>
         <ExpandableText
            text={content.body}
            expandLabel={expandLabel}
            collapseLabel={collapseLabel}
            className="mt-2"
         />
      </section>
   )
}

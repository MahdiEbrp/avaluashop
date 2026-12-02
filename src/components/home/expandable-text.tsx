'use client'

import { cn } from '@/lib/utils'
import { ChevronDownIcon, ChevronUpIcon } from 'lucide-react'
import { useState } from 'react'

/**
 * Two-line clamp with a «ادامه مطلب / بستن» toggle — keeps long SEO copy
 * present in the DOM for crawlers without wallpapering the page.
 */
export function ExpandableText({
   text,
   expandLabel,
   collapseLabel,
   className,
}: Readonly<{
   text: string
   expandLabel: string
   collapseLabel: string
   className?: string
}>) {
   const [expanded, setExpanded] = useState(false)

   return (
      <div className={className}>
         <p
            className={cn(
               'whitespace-pre-line text-xs leading-7 text-muted-foreground md:text-sm md:leading-8',
               !expanded && 'line-clamp-2'
            )}
         >
            {text}
         </p>
         <button
            type="button"
            aria-expanded={expanded}
            onClick={() => {
               setExpanded((value) => !value)
            }}
            className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-digikala transition hover:text-crimson"
         >
            {expanded ? collapseLabel : expandLabel}
            {expanded ? (
               <ChevronUpIcon className="h-4 w-4" aria-hidden="true" />
            ) : (
               <ChevronDownIcon className="h-4 w-4" aria-hidden="true" />
            )}
         </button>
      </div>
   )
}

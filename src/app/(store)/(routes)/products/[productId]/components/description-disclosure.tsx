'use client'

import { cn } from '@/lib/utils'
import { ChevronDownIcon, ChevronUpIcon } from 'lucide-react'
import { useState } from 'react'

/** «توضیحات محصول» — clamped to three lines with a toggle. */
export function DescriptionDisclosure({
   text,
   className,
}: Readonly<{
   text: string
   className?: string
}>) {
   const [expanded, setExpanded] = useState(false)

   return (
      <div className={cn('text-xs leading-7 text-muted-foreground md:text-sm', className)}>
         <p
            className={cn(
               'whitespace-pre-line',
               !expanded && 'line-clamp-3'
            )}
         >
            {text}
         </p>
         {text.length > 240 ? (
            <button
               type="button"
               aria-expanded={expanded}
               onClick={() => {
                  setExpanded((value) => !value)
               }}
               className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-digikala transition hover:text-crimson"
            >
               {expanded ? 'بستن' : 'ادامه توضیحات'}
               {expanded ? (
                  <ChevronUpIcon className="h-4 w-4" aria-hidden="true" />
               ) : (
                  <ChevronDownIcon className="h-4 w-4" aria-hidden="true" />
               )}
            </button>
         ) : null}
      </div>
   )
}

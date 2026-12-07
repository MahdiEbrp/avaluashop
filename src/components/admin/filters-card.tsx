'use client'

import {
   Accordion,
   AccordionContent,
   AccordionItem,
   AccordionTrigger,
} from '@/components/admin/ui/accordion'
import { toFaDigits } from '@/lib/dashboard-range'
import messages from '@/message/fa.json'
import { ListFilterIcon } from 'lucide-react'
import { createTranslator } from 'next-intl'
import { type ReactNode, useState } from 'react'

const commonT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'common',
})

const VALUE = 'filters'

interface FiltersCardProps {
   title: string
   /**
    * Number of active (non-default) filters in the URL. Drives the
    * auto-open behaviour and the chip shown next to the title.
    */
   activeCount: number
   children: ReactNode
}

/**
 * Collapsible «فیلترها» card shared by the admin list pages. Starts
 * collapsed when no filter is active and auto-opens as soon as one is —
 * unless the user has explicitly toggled it for that exact active state,
 * in which case their choice wins until the active state changes again.
 */
export function FiltersCard({
   title,
   activeCount,
   children,
}: Readonly<FiltersCardProps>) {
   const hasActive = activeCount > 0
   const [override, setOverride] = useState<{
      forActive: boolean
      open: boolean
   } | null>(null)

   const open =
      override !== null && override.forActive === hasActive
         ? override.open
         : hasActive

   return (
      <Accordion
         type="single"
         collapsible
         value={open ? VALUE : ''}
         onValueChange={(value) => {
            setOverride({ forActive: hasActive, open: value === VALUE })
         }}
         className="rounded-xl border border-border bg-card p-3.5"
      >
         <AccordionItem value={VALUE}>
            <AccordionTrigger
               type="button"
               aria-label={title}
               className="items-center justify-between gap-2 rounded-lg py-0 font-normal hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
               <span className="flex min-w-0 items-center gap-2">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-secondary text-secondary-foreground">
                     <ListFilterIcon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="text-sm font-semibold tracking-normal">
                     {title}
                  </span>
                  {activeCount > 0 ? (
                     <span className="rounded-full bg-secondary px-2 py-0.5 text-2xs font-medium tabular-nums text-secondary-foreground">
                        {commonT('filtersActiveCount', {
                           count: toFaDigits(activeCount),
                        })}
                     </span>
                  ) : null}
               </span>
            </AccordionTrigger>
            <AccordionContent contentClassName="pb-0 pt-3">
               {children}
            </AccordionContent>
         </AccordionItem>
      </Accordion>
   )
}

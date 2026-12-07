'use client'

import { cn } from '@/lib/utils'
import messages from '@/message/fa.json'
import { CheckIcon, CircleIcon } from 'lucide-react'
import { createTranslator } from 'next-intl'

const t = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminProducts',
})

export interface ReadinessItem {
   /** A short sentence — «عنوان محصول», not «title». */
   label: string
   done: boolean
   /** A step id to jump to when the row is clicked. */
   stepId: string
}

/**
 * What still stands between this product and the storefront.
 *
 * The wizard already refuses to publish until the schema validates, so this is
 * not a second validation pass — it is the same facts said in words, next to
 * the card preview, where the editor can see them while typing. A red asterisk
 * on a field three steps away is a poor way to learn you have not picked a
 * category.
 */
export function ReadinessChecklist({
   items,
   onJump,
}: Readonly<{
   items: readonly ReadinessItem[]
   onJump: (stepId: string) => void
}>) {
   const done = items.filter((item) => item.done).length
   const total = items.length

   return (
      <section aria-labelledby="readiness-heading" className="flex flex-col gap-2">
         <div className="flex items-baseline justify-between gap-2">
            <h2
               id="readiness-heading"
               className="text-muted-foreground text-xs font-medium"
            >
               {t('readinessTitle')}
            </h2>
            <span className="text-muted-foreground text-xs tabular-nums">
               {done === total
                  ? t('readinessAllDone')
                  : /* `next-intl` formats raw numbers with Latin digits; the
                       rest of the admin passes Persian digits in by hand. */
                    t('readinessCount', {
                       done: done.toLocaleString('fa-IR'),
                       total: total.toLocaleString('fa-IR'),
                    })}
            </span>
         </div>

         <ul className="flex flex-col gap-0.5">
            {items.map((item) => (
               <li key={item.label}>
                  <button
                     type="button"
                     onClick={() => {
                        onJump(item.stepId)
                     }}
                     className={cn(
                        'flex w-full items-start gap-2 rounded-sm px-1 py-1 text-start text-xs transition-colors',
                        item.done
                           ? 'text-muted-foreground'
                           : 'hover:bg-secondary text-foreground'
                     )}
                  >
                     {item.done ? (
                        <CheckIcon
                           className="text-tone-success mt-0.5 size-3.5 shrink-0"
                           aria-hidden
                        />
                     ) : (
                        <CircleIcon
                           className="text-muted-foreground/50 mt-0.5 size-3.5 shrink-0"
                           aria-hidden
                        />
                     )}
                     <span className={cn(item.done && 'line-through')}>
                        {item.label}
                     </span>
                     {/* Screen readers get the state; the icon is decoration. */}
                     <span className="sr-only">
                        {item.done ? t('readinessDone') : t('readinessPending')}
                     </span>
                  </button>
               </li>
            ))}
         </ul>
      </section>
   )
}

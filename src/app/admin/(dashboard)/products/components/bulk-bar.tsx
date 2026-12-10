'use client'

import { Button } from '@/components/admin/ui/button'
import { cn } from '@/lib/utils'
import messages from '@/message/fa.json'
import { EyeIcon, EyeOffIcon, Loader2, XIcon } from 'lucide-react'
import { createTranslator } from 'next-intl'
import * as React from 'react'

const t = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminProducts',
})

export type BulkAction = 'publish' | 'unpublish'

interface BulkBarProps {
   /** How many rows are selected. Zero hides the bar entirely. */
   count: number
   onClear: () => void
   /** Runs the action; resolves when the request settles. */
   onAction: (action: BulkAction) => Promise<void>
   busy?: boolean
}

/**
 * The bar that appears once rows are selected.
 *
 * It is `sticky` at the *inline-start* edge, not fixed to the bottom of the
 * viewport: a floating bar would sit on top of the last rows on a short screen
 * and would not be reachable by keyboard without a focus order of its own. Here
 * it stays inside the table's own scroll container, so it scrolls with the
 * table it acts on and never covers a row it is not acting on.
 *
 * `role="status"` on the count, not `aria-live` on the whole bar: a live region
 * around the buttons makes a screen reader announce «قابل فروش شود» every time
 * the selection changes.
 */
export function BulkBar({
   count,
   onClear,
   onAction,
   busy = false,
}: Readonly<BulkBarProps>) {
   if (count === 0) return null

   return (
      <div
         className={cn(
            'bg-card sticky top-12 z-20 flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2 shadow-sm',
            busy && 'opacity-70'
         )}
         aria-busy={busy || undefined}
      >
         <span role="status" className="text-xs font-medium">
            {t('bulkSelectedCount', { count: count.toLocaleString('fa-IR') })}
         </span>

         <div className="ms-auto flex flex-wrap items-center gap-1.5">
            <Button
               size="sm"
               variant="outline"
               disabled={busy}
               onClick={() => void onAction('publish')}
            >
               {busy ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
               ) : (
                  <EyeIcon className="size-4" aria-hidden="true" />
               )}
               {t('bulkPublish')}
            </Button>
            <Button
               size="sm"
               variant="outline"
               disabled={busy}
               onClick={() => void onAction('unpublish')}
            >
               <EyeOffIcon className="size-4" aria-hidden="true" />
               {t('bulkUnpublish')}
            </Button>
            <Button
               size="icon-sm"
               variant="ghost"
               disabled={busy}
               aria-label={t('bulkClearSelection')}
               onClick={onClear}
            >
               <XIcon className="size-4" aria-hidden="true" />
            </Button>
         </div>
      </div>
   )
}

/** Selection state plus the request, so the table only owns the checkboxes. */
export function useBulkSelection() {
   const [selected, setSelected] = React.useState<ReadonlySet<string>>(
      new Set()
   )
   const [busy, setBusy] = React.useState(false)

   const toggle = React.useCallback((id: string) => {
      setSelected((current) => {
         const next = new Set(current)
         if (next.has(id)) next.delete(id)
         else next.add(id)
         return next
      })
   }, [])

   const clear = React.useCallback(() => {
      setSelected(new Set())
   }, [])

   /**
    * Selects or clears the whole page. `ids` is the *current* page, never every
    * matching row: a bulk action on 4,000 products the admin has not seen is
    * not an action they can check the result of.
    */
   const setAll = React.useCallback((ids: readonly string[]) => {
      setSelected((current) =>
         current.size === ids.length ? new Set() : new Set(ids)
      )
   }, [])

   return { selected, toggle, clear, setAll, busy, setBusy }
}

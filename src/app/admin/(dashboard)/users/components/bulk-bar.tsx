'use client'

import { Button } from '@/components/admin/ui/button'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import * as React from 'react'
import { toast } from 'react-hot-toast'

/**
 * The bar that appears once rows are selected.
 *
 * It floats over the bottom of the viewport rather than sitting above the table,
 * because on a phone the table is three screens tall and a bar at the top is
 * gone by the time you have picked the rows you meant to pick. It is also
 * *fixed*, so it stays reachable while the list scrolls under it.
 *
 * The three actions are the ones the route supports. There is no delete here on
 * purpose: a bulk ban is reversible and a bulk delete is not, and the operator
 * who wants to delete one account can open it.
 *
 * Selection lives in the table, which owns the checkboxes; this component only
 * receives what is selected and calls back when the work is done, so a refresh
 * clears the checkboxes together with the stale rows.
 */
export interface BulkBarProps {
   selectedIds: string[]
   onClear: () => void
}

const ACTION_KEYS = {
   ban: 'bulkBan',
   unban: 'bulkUnban',
   verify: 'bulkVerify',
} as const

type BulkAction = keyof typeof ACTION_KEYS

export function BulkBar({ selectedIds, onClear }: Readonly<BulkBarProps>) {
   const t = useTranslations('adminUsers')
   const router = useRouter()
   const [pending, setPending] = React.useState<BulkAction | null>(null)

   if (selectedIds.length === 0) return null

   const run = async (action: BulkAction) => {
      /* A ban is not reversible in one click the way unverify is; asking first
         is the difference between a mis-click and a support ticket. */
      if (action === 'ban' && !globalThis.confirm(t('bulkBanConfirm', {
         count: new Intl.NumberFormat('fa-IR').format(selectedIds.length),
      }))) {
         return
      }

      setPending(action)
      try {
         const response = await fetch('/api/admin/users/bulk', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ ids: selectedIds, action }),
         })

         if (!response.ok) {
            toast.error(t('bulkFailed'))
            return
         }

         const result = (await response.json()) as {
            changed: number
            skipped: number
         }
         /* The counts are the report: «۴۰ تغییریافت، ۳ از قبل همین بود» is a
            different fact from «۴۳ انجام شد» and the operator needs the first.*/
         toast.success(
            t('bulkDone', {
               changed: new Intl.NumberFormat('fa-IR').format(result.changed),
               skipped: new Intl.NumberFormat('fa-IR').format(result.skipped),
            })
         )
         onClear()
         router.refresh()
      } catch {
         toast.error(t('bulkFailed'))
      } finally {
         setPending(null)
      }
   }

   return (
      <div
         role="region"
         aria-label={t('bulkBarLabel')}
         className="fixed inset-x-3 bottom-3 z-40 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3 shadow-lg md:inset-x-auto md:left-1/2 md:w-fit md:-translate-x-1/2"
      >
         <span className="text-sm font-medium">
            {t('bulkSelected', {
               count: new Intl.NumberFormat('fa-IR').format(selectedIds.length),
            })}
         </span>
         {(['ban', 'unban', 'verify'] as const).map((action) => (
            <Button
               key={action}
               type="button"
               size="sm"
               variant={action === 'ban' ? 'outline' : 'secondary'}
               disabled={pending !== null}
               onClick={() => void run(action)}
            >
               {t(ACTION_KEYS[action])}
            </Button>
         ))}
         <Button type="button" size="sm" variant="ghost" onClick={onClear}>
            {t('bulkClear')}
         </Button>
      </div>
   )
}

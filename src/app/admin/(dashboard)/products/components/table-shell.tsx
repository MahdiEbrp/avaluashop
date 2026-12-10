'use client'

import { type ProductColumn, ProductsTable } from './table'
import type { BulkAction } from './bulk-bar'
import type { ProductSortKey, SortDirection } from '@/lib/admin/product-filters'
import messages from '@/message/fa.json'
import toast from 'react-hot-toast'
import { createTranslator } from 'next-intl'

const t = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminProducts',
})

interface ProductsTableShellProps {
   data: ProductColumn[]
   hasActiveFilters: boolean
   sort: { key: ProductSortKey; dir: SortDirection } | null
   params: Record<string, string | undefined>
}

/**
 * The table plus its one network call.
 *
 * The table itself stays a pure component with no `fetch` in it; the wiring
 * lives here so the table can still be rendered in a test without a server, and
 * so there is exactly one place that knows the endpoint and what its response
 * means.
 *
 * The three-outcome toast is the point of this component. «قابل فروش شود» on
 * rows that were already available changes nothing, and a green «به‌روزرسانی
 * شد» would be a lie the admin would believe. The partial case is reported
 * separately too: ids can vanish between the click and the request (another
 * tab, a concurrent delete) and the other rows still change.
 */
async function postBulkAction(ids: string[], action: BulkAction) {
   try {
      const res = await fetch('/api/admin/products/bulk', {
         method: 'POST',
         headers: { 'Content-Type': 'application/json' },
         body: JSON.stringify({ ids, action }),
      })

      if (!res.ok) {
         const body = (await res.json().catch(() => null)) as
            | { error?: string }
            | null
         toast.error(body?.error ?? t('bulkFailed'))
         return
      }

      const result = (await res.json()) as {
         updated: number
         unchanged: number
         skipped: number
      }
      const nf = new Intl.NumberFormat('fa-IR')

      if (result.skipped > 0) {
         toast.warning(
            t('bulkPartial', {
               updated: nf.format(result.updated),
               skipped: nf.format(result.skipped),
            })
         )
      } else if (result.updated === 0) {
         toast.message(t('bulkNothingChanged'))
      } else {
         toast.success(t('bulkSuccess', { count: nf.format(result.updated) }))
      }
   } catch {
      /* Network failure: the rows may or may not have changed. Saying
         «انجام نشد» is the safe claim — the next read of the list will show
         the truth either way, and the alternative is telling someone a bulk
         change worked when it did not. */
      toast.error(t('bulkFailed'))
   }
}

export function ProductsTableShell({
   data,
   hasActiveFilters,
   sort,
   params,
}: Readonly<ProductsTableShellProps>) {
   return (
      <ProductsTable
         data={data}
         hasActiveFilters={hasActiveFilters}
         sort={sort}
         params={params}
         onBulkAction={postBulkAction}
      />
   )
}

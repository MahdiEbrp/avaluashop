'use client'

import { Button } from '@/components/admin/ui/button'
import messages from '@/message/fa.json'
import { DownloadIcon, Loader2Icon } from 'lucide-react'
import { createTranslator } from 'next-intl'
import * as React from 'react'

const productsT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminProducts',
})

const nf = new Intl.NumberFormat('fa-IR')

/**
 * Downloads the filtered catalogue as CSV.
 *
 * The label carries the count — «خروجی (۱۲۴ مورد)» — because the old button
 * said only «CSV» and silently exported the 25 rows of the current page. A
 * number in the label is a promise the server has to keep; the route counts
 * with the same `where` the table used.
 */
export function ExportCsvButton({
   count,
   params,
}: Readonly<{ count: number; params: Record<string, string | undefined> }>) {
   const [pending, setPending] = React.useState(false)

   const download = async () => {
      setPending(true)
      try {
         /* Only the filters, never `page`/`per`: the file is the whole list. */
         const query = new URLSearchParams()
         for (const [key, value] of Object.entries(params)) {
            if (value && key !== 'page' && key !== 'per') query.set(key, value)
         }

         const response = await fetch(
            `/api/admin/products/export?${query.toString()}`,
            { cache: 'no-store' }
         )
         if (!response.ok) throw new Error('EXPORT_FAILED')

         const blob = await response.blob()
         const url = URL.createObjectURL(blob)
         const anchor = document.createElement('a')
         anchor.href = url
         anchor.download = 'products.csv'
         anchor.click()
         URL.revokeObjectURL(url)
      } catch {
         /* The button is the only feedback surface here; leaving it enabled
            lets the operator retry. A toast would be better and arrives with
            the notification work. */
      } finally {
         setPending(false)
      }
   }

   return (
      <Button
         variant="outline"
         onClick={() => void download()}
         disabled={pending || count === 0}
      >
         {pending ? (
            <Loader2Icon className="me-2 size-4 animate-spin" aria-hidden />
         ) : (
            <DownloadIcon className="me-2 size-4" aria-hidden />
         )}
         {productsT('exportCsvCount', { count: nf.format(count) })}
      </Button>
   )
}

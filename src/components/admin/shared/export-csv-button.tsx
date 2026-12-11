'use client'

import { Button } from '@/components/admin/ui/button'
import { DownloadIcon, Loader2Icon } from 'lucide-react'
import * as React from 'react'

/**
 * Downloads a filtered list as CSV.
 *
 * The label carries the count — «خروجی (۱۲۴ مورد)» — because the first version
 * said only «CSV» and silently exported the 25 rows of the current page. A
 * number in the label is a promise the server has to keep; every route behind
 * this button counts with the same `where` the table used.
 *
 * `endpoint` and `filename` are props because the products page is no longer
 * the only caller. The first version hard-coded `/api/admin/products/export`
 * and `products.csv`, which made the component un-reusable in the way that
 * matters: a second user would have copied it, and the copies would drift.
 */
export function ExportCsvButton({
   count,
   params,
   endpoint,
   filename,
   label,
}: Readonly<{
   count: number
   params: Record<string, string | undefined>
   /** API path, e.g. `/api/admin/users/export`. */
   endpoint: string
   /** Download name, e.g. `users.csv`. */
   filename: string
   /** The label, already translated by the calling server component. */
   label: string
}>) {
   const [pending, setPending] = React.useState(false)

   const download = async () => {
      setPending(true)
      try {
         /* Only the filters, never `page`/`per`: the file is the whole list. */
         const query = new URLSearchParams()
         for (const [key, value] of Object.entries(params)) {
            if (value && key !== 'page' && key !== 'per') query.set(key, value)
         }

         const response = await fetch(`${endpoint}?${query.toString()}`, {
            cache: 'no-store',
         })
         if (!response.ok) throw new Error('EXPORT_FAILED')

         const blob = await response.blob()
         const url = URL.createObjectURL(blob)
         const anchor = document.createElement('a')
         anchor.href = url
         anchor.download = filename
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
         {label}
      </Button>
   )
}

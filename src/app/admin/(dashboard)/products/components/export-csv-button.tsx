'use client'

import { Button } from '@/components/admin/ui/button'
import messages from '@/message/fa.json'
import { DownloadIcon } from 'lucide-react'
import { createTranslator } from 'next-intl'

const productsT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminProducts',
})

export interface ProductCsvRow {
   id: string
   title: string
   price: number
   discount: number
   stock: number
   sales: number
   isAvailable: boolean
   category: string
   brand: string
}

function csvEscape(value: string | number | boolean): string {
   const text = String(value)
   if (/[",\n]/.test(text)) {
      return `"${text.replaceAll('"', '""')}"`
   }
   return text
}

/** Downloads the rows on the current page as a CSV file. */
export function ExportCsvButton({ rows }: Readonly<{ rows: ProductCsvRow[] }>) {
   const headers = [
      'id',
      'title',
      'price',
      'discount',
      'stock',
      'sales',
      'isAvailable',
      'category',
      'brand',
   ]

   function onExport() {
      const lines = [
         headers.join(','),
         ...rows.map((row) =>
            [
               row.id,
               row.title,
               row.price,
               row.discount,
               row.stock,
               row.sales,
               row.isAvailable,
               row.category,
               row.brand,
            ]
               .map((cell) => csvEscape(cell))
               .join(',')
         ),
      ]
      const blob = new Blob([`﻿${lines.join('\n')}`], {
         type: 'text/csv;charset=utf-8',
      })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'products.csv'
      anchor.click()
      URL.revokeObjectURL(url)
   }

   return (
      <Button type="button" variant="outline" size="sm" onClick={onExport}>
         <DownloadIcon className="me-2 h-4 w-4" aria-hidden="true" />
         {productsT('exportCsv')}
      </Button>
   )
}

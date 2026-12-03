'use client'

import { Badge } from '@/components/admin/ui/badge'
import { Button } from '@/components/admin/ui/button'
import messages from '@/message/fa.json'
import { getPriceBreakdown } from '@/lib/price'
import { LOW_STOCK_THRESHOLD } from './constants'
import { formatter } from '@/lib/utils'
import { CheckIcon, EditIcon, XIcon } from 'lucide-react'
import { createTranslator } from 'next-intl'
import Image from 'next/image'
import Link from 'next/link'

export interface ProductColumn {
   id: string
   title: string
   /** Raw integers, needed for the live breakdown rendered in the row. */
   priceValue: number
   discountValue: number
   category: string
   brand: string
   sales: number
   stock: number
   isAvailable: boolean
   image: string | null
}

const productsT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminProducts',
})
const commonT = createTranslator({ locale: 'fa', messages, namespace: 'common' })

interface ProductsTableProps {
   data: ProductColumn[]
}

function StockCell({ stock }: Readonly<{ stock: number }>) {
   if (stock === 0) {
      return <Badge tone="danger">{productsT('stockOutBadge')}</Badge>
   }
   if (stock <= LOW_STOCK_THRESHOLD) {
      return (
         <Badge tone="warning">
            {formatter.format(stock)} — {productsT('stockLowBadge')}
         </Badge>
      )
   }
   return (
      <span className="tabular-nums">
         {productsT('inStockBadge', { count: formatter.format(stock) })}
      </span>
   )
}

function AvailabilityCell({ value }: Readonly<{ value: boolean }>) {
   return (
      <span className="inline-flex items-center gap-1.5">
         {value ? (
            <>
               <CheckIcon className="h-4 w-4 text-success" aria-hidden="true" />
               <span className="text-sm">{productsT('statusActive')}</span>
            </>
         ) : (
            <>
               <XIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
               <span className="text-sm text-muted-foreground">
                  {productsT('statusInactive')}
               </span>
            </>
         )}
      </span>
   )
}

function PriceCell({ item }: Readonly<{ item: ProductColumn }>) {
   const breakdown = getPriceBreakdown(item.priceValue, item.discountValue)
   if (breakdown.discount <= 0) {
      return (
         <div className="whitespace-nowrap tabular-nums">
            {commonT('toman', { amount: formatter.format(breakdown.finalPrice) })}
         </div>
      )
   }
   return (
      <div className="whitespace-nowrap leading-tight">
         <div className="tabular-nums font-medium">
            {commonT('toman', { amount: formatter.format(breakdown.finalPrice) })}
         </div>
         <div className="text-xs tabular-nums text-muted-foreground line-through">
            {commonT('toman', { amount: formatter.format(item.priceValue) })}
         </div>
      </div>
   )
}

function RowActions({ id }: Readonly<{ id: string }>) {
   return (
      <div className="flex items-center gap-1">
         <Link
            href={`/products/${id}`}
            aria-label={productsT('viewAction')}
            title={productsT('viewAction')}
         >
            <Button size="icon" variant="outline">
               <ImageViewIcon />
            </Button>
         </Link>
         <Link
            href={`/admin/products/${id}`}
            aria-label={productsT('editAction')}
            title={productsT('editAction')}
         >
            <Button size="icon" variant="outline">
               <EditIcon className="h-4 w-4" />
            </Button>
         </Link>
      </div>
   )
}

function ImageViewIcon() {
   return (
      <svg
         xmlns="http://www.w3.org/2000/svg"
         viewBox="0 0 24 24"
         fill="none"
         stroke="currentColor"
         strokeWidth={2}
         strokeLinecap="round"
         strokeLinejoin="round"
         className="h-4 w-4"
         aria-hidden="true"
      >
         <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
         <circle cx="12" cy="12" r="3" />
      </svg>
   )
}

function Thumb({ item }: Readonly<{ item: ProductColumn }>) {
   return (
      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-md border border-border bg-secondary">
         {item.image ? (
            <Image
               src={item.image}
               alt={item.title}
               fill
               sizes="48px"
               className="object-contain p-1"
            />
         ) : (
            <span
               aria-hidden="true"
               className="flex h-full w-full items-center justify-center text-lg font-bold text-muted-foreground"
            >
               {item.title.trim().charAt(0) || '؟'}
            </span>
         )}
      </div>
   )
}

export function ProductsTable({ data }: Readonly<ProductsTableProps>) {
   if (data.length === 0) {
      return (
         <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            {commonT('noResults')}
         </div>
      )
   }

   return (
      <>
         {/* Desktop / tablet table */}
         <div className="hidden overflow-x-auto rounded-xl border border-border md:block">
            <table className="w-full min-w-192 text-sm">
               <thead className="bg-secondary/60 text-xs text-muted-foreground">
                  <tr>
                     <th scope="col" className="px-3 py-2 text-start font-medium">
                        {productsT('colProduct')}
                     </th>
                     <th scope="col" className="px-3 py-2 text-start font-medium">
                        {productsT('colPrice')}
                     </th>
                     <th scope="col" className="px-3 py-2 text-start font-medium">
                        {productsT('colCategory')}
                     </th>
                     <th scope="col" className="px-3 py-2 text-start font-medium">
                        {productsT('colStock')}
                     </th>
                     <th scope="col" className="px-3 py-2 text-start font-medium">
                        {productsT('colSales')}
                     </th>
                     <th scope="col" className="px-3 py-2 text-start font-medium">
                        {productsT('colStatus')}
                     </th>
                     <th scope="col" className="px-3 py-2 text-start font-medium">
                        {productsT('colActions')}
                     </th>
                  </tr>
               </thead>
               <tbody className="divide-y divide-border">
                  {data.map((item) => (
                     <tr key={item.id} className="align-middle">
                        <td className="px-3 py-2">
                           <div className="flex min-w-0 items-center gap-2">
                              <Thumb item={item} />
                              <div className="min-w-0">
                                 <div className="max-w-56 truncate font-medium" title={item.title}>
                                    {item.title}
                                 </div>
                                 <div className="text-2xs tabular-nums text-muted-foreground">
                                    {item.id}
                                 </div>
                              </div>
                           </div>
                        </td>
                        <td className="px-3 py-2">
                           <PriceCell item={item} />
                        </td>
                        <td className="px-3 py-2">
                           <div className="max-w-36 truncate" title={item.category}>
                              {item.category}
                           </div>
                           <div
                              className="max-w-36 truncate text-2xs text-muted-foreground"
                              title={item.brand}
                           >
                              {item.brand}
                           </div>
                        </td>
                        <td className="px-3 py-2">
                           <StockCell stock={item.stock} />
                        </td>
                        <td className="px-3 py-2 tabular-nums">
                           {formatter.format(item.sales)}
                        </td>
                        <td className="px-3 py-2">
                           <AvailabilityCell value={item.isAvailable} />
                        </td>
                        <td className="px-3 py-2">
                           <RowActions id={item.id} />
                        </td>
                     </tr>
                  ))}
               </tbody>
            </table>
         </div>

         {/* Mobile cards */}
         <ul className="grid gap-2 md:hidden">
            {data.map((item) => (
               <li
                  key={item.id}
                  className="rounded-xl border border-border bg-card p-3 shadow-sm"
               >
                  <div className="flex items-start gap-3">
                     <Thumb item={item} />
                     <div className="min-w-0 flex-1">
                        <div className="line-clamp-2 text-sm font-medium" title={item.title}>
                           {item.title}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                           <AvailabilityCell value={item.isAvailable} />
                           <StockCell stock={item.stock} />
                        </div>
                     </div>
                     <RowActions id={item.id} />
                  </div>
                  <div className="mt-2 flex flex-wrap items-end justify-between gap-2 border-t border-border pt-2">
                     <PriceCell item={item} />
                     <div className="text-2xs text-muted-foreground">
                        {item.category} · {item.brand}
                     </div>
                  </div>
               </li>
            ))}
         </ul>
      </>
   )
}

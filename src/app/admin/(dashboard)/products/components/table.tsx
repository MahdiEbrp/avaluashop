'use client'

import { Badge } from '@/components/admin/ui/badge'
import { Button } from '@/components/admin/ui/button'
import messages from '@/message/fa.json'
import { getPriceBreakdown } from '@/lib/price'
import { LOW_STOCK_THRESHOLD } from './constants'
import { cn, formatter } from '@/lib/utils'
import {
   CheckIcon,
   EditIcon,
   PackageOpenIcon,
   PlusIcon,
   SearchXIcon,
   XIcon,
} from 'lucide-react'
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
   /**
    * Distinguishes «store has no products yet» from «filters matched nothing»
    * so the empty state can offer the right recovery.
    */
   hasActiveFilters?: boolean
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
      <span className="tabular-nums text-muted-foreground">
         {productsT('inStockBadge', { count: formatter.format(stock) })}
      </span>
   )
}

function AvailabilityCell({ value }: Readonly<{ value: boolean }>) {
   return (
      <span
         className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-2xs font-semibold',
            value
               ? 'bg-success/10 text-success'
               : 'bg-muted text-muted-foreground'
         )}
      >
         {value ? (
            <>
               <CheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
               <span className="text-2xs">{productsT('statusActive')}</span>
            </>
         ) : (
            <>
               <XIcon className="h-3.5 w-3.5" aria-hidden="true" />
               <span className="text-2xs">{productsT('statusInactive')}</span>
            </>
         )}
      </span>
   )
}

function PriceCell({ item }: Readonly<{ item: ProductColumn }>) {
   const breakdown = getPriceBreakdown(item.priceValue, item.discountValue)
   if (breakdown.discount <= 0) {
      return (
         <div className="whitespace-nowrap tabular-nums font-semibold text-foreground">
            {commonT('toman', { amount: formatter.format(breakdown.finalPrice) })}
         </div>
      )
   }
   return (
      <div className="whitespace-nowrap leading-tight">
         <div className="tabular-nums font-semibold text-foreground">
            {commonT('toman', { amount: formatter.format(breakdown.finalPrice) })}
         </div>
         <div className="text-2xs tabular-nums text-muted-foreground line-through">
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
            <Button size="icon" variant="ghost" className="text-muted-foreground hover:text-foreground">
               <ImageViewIcon />
            </Button>
         </Link>
         <Link
            href={`/admin/products/${id}`}
            aria-label={productsT('editAction')}
            title={productsT('editAction')}
         >
            <Button size="icon" variant="ghost" className="text-muted-foreground hover:text-foreground">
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
      <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-border bg-secondary">
         {item.image ? (
            <Image
               src={item.image}
               alt={item.title}
               fill
               sizes="56px"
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

function EmptyState({ hasActiveFilters }: Readonly<{ hasActiveFilters: boolean }>) {
   if (!hasActiveFilters) {
      return (
         <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-secondary text-muted-foreground">
               <PackageOpenIcon className="h-7 w-7" aria-hidden="true" />
            </span>
            <p className="text-base font-semibold tracking-tight">
               {productsT('productsFreshTitle')}
            </p>
            <p className="max-w-md text-sm leading-6 text-muted-foreground">
               {productsT('productsFreshDescription')}
            </p>
            <Link href="/admin/products/new" className="mt-1">
               <Button size="sm">
                  <PlusIcon className="me-1.5 h-4 w-4" aria-hidden="true" />
                  {productsT('productsFreshCta')}
               </Button>
            </Link>
         </div>
      )
   }

   return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center">
         <span className="grid h-14 w-14 place-items-center rounded-2xl bg-secondary text-muted-foreground">
            <SearchXIcon className="h-7 w-7" aria-hidden="true" />
         </span>
         <p className="text-base font-semibold tracking-tight">
            {productsT('productsEmptyTitle')}
         </p>
         <p className="max-w-md text-sm leading-6 text-muted-foreground">
            {productsT('productsEmptyDescription')}
         </p>
         <Link href="/admin/products" className="mt-1">
            <Button size="sm" variant="outline">
               <XIcon className="me-1.5 h-4 w-4" aria-hidden="true" />
               {productsT('productsEmptyClear')}
            </Button>
         </Link>
      </div>
   )
}

export function ProductsTable({
   data,
   hasActiveFilters = false,
}: Readonly<ProductsTableProps>) {
   if (data.length === 0) {
      return <EmptyState hasActiveFilters={hasActiveFilters} />
   }

   return (
      <>
         {/* Desktop / tablet table */}
         <div className="hidden overflow-hidden rounded-xl border border-border bg-card md:block">
            <table className="w-full min-w-192 text-sm">
               <thead className="bg-secondary/50">
                  <tr>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {productsT('colProduct')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {productsT('colPrice')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {productsT('colCategory')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {productsT('colStock')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {productsT('colSales')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {productsT('colStatus')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {productsT('colActions')}
                     </th>
                  </tr>
               </thead>
               <tbody className="divide-y divide-border">
                  {data.map((item) => (
                     <tr key={item.id} className="align-middle transition-colors hover:bg-muted/40">
                        <td className="px-3 py-2">
                           <div className="flex min-w-0 items-center gap-2.5">
                              <Thumb item={item} />
                              <div className="min-w-0">
                                 <div className="max-w-56 truncate font-medium" title={item.title}>
                                    {item.title}
                                 </div>
                                 <div className="text-3xs tabular-nums text-muted-foreground/80">
                                    {item.id}
                                 </div>
                              </div>
                           </div>
                        </td>
                        <td className="px-3 py-2">
                           <PriceCell item={item} />
                        </td>
                        <td className="px-3 py-2">
                           <div className="max-w-36 truncate font-medium" title={item.category}>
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
                        <td className="px-3 py-2 tabular-nums text-muted-foreground">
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
                  className="flex items-start gap-3 rounded-xl border border-border bg-card p-3"
               >
                  <Thumb item={item} />
                  <div className="min-w-0 flex-1">
                     <div className="line-clamp-2 text-sm font-medium" title={item.title}>
                        {item.title}
                     </div>
                     <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        <AvailabilityCell value={item.isAvailable} />
                        <StockCell stock={item.stock} />
                     </div>
                     <div className="mt-2 flex flex-wrap items-end justify-between gap-2 border-t border-border/70 pt-2">
                        <PriceCell item={item} />
                        <div className="text-2xs text-muted-foreground">
                           {item.category} · {item.brand}
                        </div>
                     </div>
                  </div>
                  <RowActions id={item.id} />
               </li>
            ))}
         </ul>
      </>
   )
}

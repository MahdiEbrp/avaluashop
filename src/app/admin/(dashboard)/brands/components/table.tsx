'use client'

import { Button } from '@/components/admin/ui/button'
import messages from '@/message/fa.json'
import { PencilIcon, SearchXIcon, TagIcon, XIcon } from 'lucide-react'
import { createTranslator } from 'next-intl'
import Link from 'next/link'

export interface BrandColumn {
   id: string
   title: string
   products: number
}

const brandsT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminBrands',
})

const nf = new Intl.NumberFormat('fa-IR')

interface BrandTableProps {
   data: BrandColumn[]
   /**
    * Distinguishes «store has no brands yet» from «filters matched nothing»
    * so the empty state can offer the right recovery.
    */
   hasActiveFilters?: boolean
}

function RowActions({ id }: Readonly<{ id: string }>) {
   return (
      <Button
         size="icon"
         variant="ghost"
         className="text-muted-foreground hover:text-foreground"
         asChild
      >
         <Link
            href={`/admin/brands/${id}`}
            aria-label={brandsT('viewAction')}
            title={brandsT('viewAction')}
         >
            <PencilIcon className="h-4 w-4" aria-hidden="true" />
         </Link>
      </Button>
   )
}

function EmptyState({
   hasActiveFilters,
}: Readonly<{ hasActiveFilters: boolean }>) {
   if (!hasActiveFilters) {
      return (
         <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-secondary text-muted-foreground">
               <TagIcon className="h-7 w-7" aria-hidden="true" />
            </span>
            <p className="text-base font-semibold tracking-normal">
               {brandsT('brandsFreshTitle')}
            </p>
            <p className="max-w-md text-sm leading-6 text-muted-foreground">
               {brandsT('brandsFreshDescription')}
            </p>
         </div>
      )
   }

   return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center">
         <span className="grid h-14 w-14 place-items-center rounded-2xl bg-secondary text-muted-foreground">
            <SearchXIcon className="h-7 w-7" aria-hidden="true" />
         </span>
         <p className="text-base font-semibold tracking-normal">
            {brandsT('brandsEmptyTitle')}
         </p>
         <p className="max-w-md text-sm leading-6 text-muted-foreground">
            {brandsT('brandsEmptyDescription')}
         </p>
         <Button size="sm" variant="outline" asChild>
            <Link href="/admin/brands" className="mt-1">
               <XIcon className="me-1.5 h-4 w-4" aria-hidden="true" />
               {brandsT('brandsEmptyClear')}
            </Link>
         </Button>
      </div>
   )
}

export function BrandTable({
   data,
   hasActiveFilters = false,
}: Readonly<BrandTableProps>) {
   if (data.length === 0) {
      return <EmptyState hasActiveFilters={hasActiveFilters} />
   }

   return (
      <>
         {/* Desktop / tablet table */}
         <div className="bg-card hidden overflow-x-auto rounded-lg border border-border md:block">
            <table className="w-full min-w-160 text-sm">
               <thead className="bg-secondary/50">
                  <tr>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {brandsT('colTitle')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {brandsT('colProducts')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {brandsT('colActions')}
                     </th>
                  </tr>
               </thead>
               <tbody className="divide-y divide-border">
                  {data.map((item) => (
                     <tr
                        key={item.id}
                        className="align-middle transition-colors hover:bg-muted/40"
                     >
                        <td className="px-3 py-2 font-semibold">
                           {item.title}
                        </td>
                        <td className="px-3 py-2 tabular-nums text-muted-foreground">
                           {nf.format(item.products)}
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
                  className="flex items-start gap-3 rounded-lg border border-border bg-card p-3"
               >
                  <div className="min-w-0 flex-1">
                     <div className="flex items-start justify-between gap-2">
                        <span className="truncate text-sm font-semibold">
                           {item.title}
                        </span>
                        <span className="whitespace-nowrap text-2xs tabular-nums text-muted-foreground">
                           {brandsT('productsCount', {
                              count: nf.format(item.products),
                           })}
                        </span>
                     </div>
                  </div>
                  <RowActions id={item.id} />
               </li>
            ))}
         </ul>
      </>
   )
}

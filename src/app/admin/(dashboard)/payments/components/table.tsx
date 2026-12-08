'use client'

import { Button } from '@/components/admin/ui/button'
import {
   StatusBadge,
   paymentStatusTone,
} from '@/components/admin/ui/status-badge'
import messages from '@/message/fa.json'
import { CreditCardIcon, EyeIcon, SearchXIcon, XIcon } from 'lucide-react'
import { createTranslator } from 'next-intl'
import Link from 'next/link'

export type PaymentStatus = 'Processing' | 'Paid' | 'Failed' | 'Denied'

export interface PaymentColumn {
   id: string
   payable: string
   number: string
   date: string
   status: PaymentStatus | (string & {})
}

const paymentsT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminPayments',
})

interface PaymentTableProps {
   data: PaymentColumn[]
   /**
    * Distinguishes «store has no payments yet» from «filters matched nothing»
    * so the empty state can offer the right recovery.
    */
   hasActiveFilters?: boolean
}

const STATUS_LABELS: Record<string, string> = {
   Paid: paymentsT('statusPaid'),
   Processing: paymentsT('statusProcessing'),
   Failed: paymentsT('statusFailed'),
   Denied: paymentsT('statusDenied'),
}

/**
 * The shared badge, not a local chip with its own palette.
 *
 * The hand-rolled version gave «Denied» the same red as «Failed» and drew an ✗
 * next to anything that was not «Paid» — including a payment that was simply
 * still processing. The tones now come from one map, so a status means the same
 * thing on this table, the orders table and the dashboard.
 */
function StatusCell({ status }: Readonly<{ status: string }>) {
   const label = STATUS_LABELS[status] ?? status

   return <StatusBadge status={paymentStatusTone(status)}>{label}</StatusBadge>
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
            href={`/admin/payments/${id}`}
            aria-label={paymentsT('viewAction')}
            title={paymentsT('viewAction')}
         >
            <EyeIcon className="h-4 w-4" aria-hidden="true" />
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
               <CreditCardIcon className="h-7 w-7" aria-hidden="true" />
            </span>
            <p className="text-base font-semibold tracking-normal">
               {paymentsT('paymentsFreshTitle')}
            </p>
            <p className="max-w-md text-sm leading-6 text-muted-foreground">
               {paymentsT('paymentsFreshDescription')}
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
            {paymentsT('paymentsEmptyTitle')}
         </p>
         <p className="max-w-md text-sm leading-6 text-muted-foreground">
            {paymentsT('paymentsEmptyDescription')}
         </p>
         <Button size="sm" variant="outline" asChild>
            <Link href="/admin/payments" className="mt-1">
               <XIcon className="me-1.5 h-4 w-4" aria-hidden="true" />
               {paymentsT('paymentsEmptyClear')}
            </Link>
         </Button>
      </div>
   )
}

export function PaymentTable({
   data,
   hasActiveFilters = false,
}: Readonly<PaymentTableProps>) {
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
                        {paymentsT('colNumber')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {paymentsT('colDate')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {paymentsT('colAmount')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {paymentsT('colStatus')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {paymentsT('colActions')}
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
                           {item.number}
                        </td>
                        <td className="px-3 py-2 tabular-nums text-muted-foreground">
                           {item.date}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap tabular-nums font-semibold text-foreground">
                           {item.payable}
                        </td>
                        <td className="px-3 py-2">
                           <StatusCell status={item.status} />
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
                        <span className="text-sm font-semibold">
                           {item.number}
                        </span>
                        <span className="text-2xs tabular-nums text-muted-foreground">
                           {item.date}
                        </span>
                     </div>
                     <div className="mt-2 flex flex-wrap items-end justify-between gap-2 border-t border-border/70 pt-2">
                        <span className="whitespace-nowrap tabular-nums text-sm font-semibold">
                           {item.payable}
                        </span>
                        <StatusCell status={item.status} />
                     </div>
                  </div>
                  <RowActions id={item.id} />
               </li>
            ))}
         </ul>
      </>
   )
}

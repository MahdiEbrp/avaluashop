'use client'

import { Button } from '@/components/admin/ui/button'
import {
   StatusBadge,
   orderStatusTone,
} from '@/components/admin/ui/status-badge'
import { cn } from '@/lib/utils'
import messages from '@/message/fa.json'
import {
   CheckIcon,
   EyeIcon,
   SearchXIcon,
   ShoppingCartIcon,
   XIcon,
} from 'lucide-react'
import { createTranslator } from 'next-intl'
import Link from 'next/link'

export interface OrderColumn {
   id: string
   isPaid: boolean
   /** The `OrderStatusEnum` value — what the order is actually doing. */
   status: string
   payable: string
   number: string
   date: string
   createdAt: string
}

const ordersT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminOrders',
})

interface OrderTableProps {
   data: OrderColumn[]
   /**
    * Distinguishes «store has no orders yet» from «filters matched nothing»
    * so the empty state can offer the right recovery.
    */
   hasActiveFilters?: boolean
}

function PaymentCell({ isPaid }: Readonly<{ isPaid: boolean }>) {
   return (
      <span
         className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-2xs font-semibold',
            isPaid
               ? 'bg-success/10 text-success'
               : 'bg-warning-soft text-warning-foreground'
         )}
      >
         {isPaid ? (
            <>
               <CheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
               <span className="text-2xs">{ordersT('statusPaid')}</span>
            </>
         ) : (
            <>
               <XIcon className="h-3.5 w-3.5" aria-hidden="true" />
               <span className="text-2xs">{ordersT('statusPending')}</span>
            </>
         )}
      </span>
   )
}

/**
 * The order's actual state, not just whether money arrived.
 *
 * The table used to show a paid/unpaid chip and nothing else, so a delivered
 * order and a cancelled one looked identical. `orderStatusTone` existed but no
 * screen called it — and it would have returned `neutral` for everything
 * anyway, because its keys were lowercase against a PascalCase enum.
 */
function StatusCell({ status }: Readonly<{ status: string }>) {
   const label = ORDER_STATUS_LABELS[status] ?? status

   return <StatusBadge status={orderStatusTone(status)}>{label}</StatusBadge>
}

const ORDER_STATUS_LABELS: Record<string, string> = {
   PendingPayment: ordersT('statusPending'),
   Processing: ordersT('statusProcessing'),
   Shipped: ordersT('statusShipped'),
   Delivered: ordersT('statusDelivered'),
   ReturnProcessing: ordersT('statusReturnProcessing'),
   ReturnCompleted: ordersT('statusReturnCompleted'),
   Cancelled: ordersT('statusCancelled'),
   RefundProcessing: ordersT('statusRefundProcessing'),
   RefundCompleted: ordersT('statusRefundCompleted'),
   Denied: ordersT('statusDenied'),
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
            href={`/admin/orders/${id}`}
            aria-label={ordersT('viewAction')}
            title={ordersT('viewAction')}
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
               <ShoppingCartIcon className="h-7 w-7" aria-hidden="true" />
            </span>
            <p className="text-base font-semibold tracking-normal">
               {ordersT('ordersFreshTitle')}
            </p>
            <p className="max-w-md text-sm leading-6 text-muted-foreground">
               {ordersT('ordersFreshDescription')}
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
            {ordersT('ordersEmptyTitle')}
         </p>
         <p className="max-w-md text-sm leading-6 text-muted-foreground">
            {ordersT('ordersEmptyDescription')}
         </p>
         <Button size="sm" variant="outline" asChild>
            <Link href="/admin/orders" className="mt-1">
               <XIcon className="me-1.5 h-4 w-4" aria-hidden="true" />
               {ordersT('ordersEmptyClear')}
            </Link>
         </Button>
      </div>
   )
}

export function OrderTable({
   data,
   hasActiveFilters = false,
}: Readonly<OrderTableProps>) {
   if (data.length === 0) {
      return <EmptyState hasActiveFilters={hasActiveFilters} />
   }

   return (
      <>
         {/* Desktop / tablet table */}
         <div className="bg-card hidden overflow-x-auto rounded-lg border border-border md:block">
            <table className="w-full min-w-180 text-sm">
               <thead className="bg-secondary/50">
                  <tr>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {ordersT('colNumber')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {ordersT('colDate')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {ordersT('colPayable')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {ordersT('colPaid')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {ordersT('colStatus')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {ordersT('colActions')}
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
                           <PaymentCell isPaid={item.isPaid} />
                        </td>
                        <td className="px-3 py-2">
                           <StatusCell status={item.status} />
                        </td>
                        <td className="w-16 px-3 py-2">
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
                        <div className="flex flex-wrap items-center gap-1.5">
                           <PaymentCell isPaid={item.isPaid} />
                           <StatusCell status={item.status} />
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

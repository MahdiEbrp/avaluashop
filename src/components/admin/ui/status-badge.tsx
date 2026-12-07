import { cn } from '@/lib/utils'
import { Badge, type BadgeTone } from '@/components/admin/ui/badge'

/**
 * The five states a thing can be in, rendered the same way everywhere.
 *
 * Before this there were three: a `Badge` with a hardcoded `bg-emerald-100`,
 * another with `bg-amber-100`, and a bespoke `<span>` per table. All of them
 * now come through here, so "paid" looks like "paid" on the orders table, the
 * payments table and the order detail page.
 */
export type Status = 'success' | 'warning' | 'danger' | 'info' | 'neutral'

const TONE_BY_STATUS: Record<Status, BadgeTone> = {
   success: 'success',
   warning: 'warning',
   danger: 'danger',
   info: 'info',
   neutral: 'neutral',
}

export interface StatusBadgeProps {
   status: Status
   children: React.ReactNode
   className?: string
   /** The dot is part of the design; pass `false` only inside a dense cell. */
   dot?: boolean
}

export function StatusBadge({
   status,
   children,
   className,
   dot = true,
}: Readonly<StatusBadgeProps>) {
   return (
      <Badge
         tone={TONE_BY_STATUS[status]}
         dot={dot}
         className={cn('font-medium', className)}
      >
         {children}
      </Badge>
   )
}

/**
 * Maps the app's order/payment status strings onto the five states. Kept in
 * one place so adding a status is a one-line change instead of a grep.
 */
const ORDER_STATUS_MAP: Record<string, Status> = {
   pending: 'warning',
   awaiting_payment: 'warning',
   paid: 'success',
   processing: 'info',
   shipped: 'info',
   delivered: 'success',
   completed: 'success',
   cancelled: 'neutral',
   refunded: 'neutral',
   failed: 'danger',
}

export function orderStatusTone(status: string): Status {
   return ORDER_STATUS_MAP[status] ?? 'neutral'
}

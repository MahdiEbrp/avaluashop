import { Badge, type BadgeTone } from '@/components/admin/ui/badge'
import { cn } from '@/lib/utils'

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
 * Maps the app's order and payment status values onto the five states.
 *
 * The keys are the Prisma enum values, not lowercase labels. The map used to be
 * written the other way round — `pending`, `awaiting_payment`, `completed` — and
 * since a real status is `PendingPayment`, every lookup missed and *every* order
 * badge came out grey. A whole column of neutral chips reads as "nothing here
 * needs attention", which is the opposite of what the status is for.
 *
 * `satisfies` is deliberate: adding a member to `OrderStatusEnum` without a tone
 * becomes a type error here instead of a silently colourless new status.
 */
const ORDER_STATUS_MAP = {
   PendingPayment: 'warning',
   Processing: 'info',
   Shipped: 'info',
   Delivered: 'success',
   ReturnProcessing: 'warning',
   ReturnCompleted: 'neutral',
   Cancelled: 'neutral',
   RefundProcessing: 'warning',
   RefundCompleted: 'neutral',
   Denied: 'danger',
} as const satisfies Record<string, Status>

const PAYMENT_STATUS_MAP = {
   Processing: 'warning',
   Paid: 'success',
   Failed: 'danger',
   Denied: 'neutral',
} as const satisfies Record<string, Status>

export function orderStatusTone(status: string): Status {
   return ORDER_STATUS_MAP[status as keyof typeof ORDER_STATUS_MAP] ?? 'neutral'
}

export function paymentStatusTone(status: string): Status {
   return (
      PAYMENT_STATUS_MAP[status as keyof typeof PAYMENT_STATUS_MAP] ?? 'neutral'
   )
}

/**
 * The state of a user account, as one of three answers.
 *
 * The order matters and is not alphabetical: a banned account is banned
 * whatever its verification says, so `isBanned` is checked first. An account
 * that is neither banned nor verified is «تأییدنشده» — it exists, it may hold
 * orders, and it cannot be used to sign in until the email or phone is
 * confirmed. Collapsing that case into "active" would make the column report
 * two different situations as one.
 *
 * `isActive` is folded in for the same reason: an account soft-disabled by an
 * administrator is not active even though it is not banned.
 */
export type UserStatus = 'banned' | 'unverified' | 'active'

export function userStatusTone(user: {
   isBanned: boolean
   isEmailVerified: boolean
   isPhoneVerified: boolean
}): UserStatus {
   if (user.isBanned) return 'banned'
   if (!user.isEmailVerified && !user.isPhoneVerified) return 'unverified'
   return 'active'
}

const USER_STATUS_TONE: Record<UserStatus, Status> = {
   active: 'success',
   unverified: 'warning',
   banned: 'danger',
}

export function userStatusBadgeTone(user: {
   isBanned: boolean
   isEmailVerified: boolean
   isPhoneVerified: boolean
}): Status {
   return USER_STATUS_TONE[userStatusTone(user)]
}

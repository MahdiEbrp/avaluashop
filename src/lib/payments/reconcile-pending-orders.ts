import { isTomanAmount, tomanToRial } from '@/lib/money'
import {
   completePendingOrder,
   releasePendingOrder,
} from '@/lib/payments/order-lifecycle'
import { sendPaidOrderNotification } from '@/lib/payments/paid-notification'
import { verifyTabapayPayment } from '@/lib/payments/tabapay'
import prisma from '@/lib/prisma'

export const DEFAULT_PENDING_ORDER_EXPIRY_MINUTES = 30
export const MIN_PENDING_ORDER_EXPIRY_MINUTES = 5
export const MAX_PENDING_ORDER_EXPIRY_MINUTES = 1440
export const DEFAULT_RECONCILE_BATCH_SIZE = 50
export const MAX_RECONCILE_BATCH_SIZE = 100

/**
 * An order whose payment reached the gateway is never released on a timer. Once
 * it is older than this it is *verified* against the provider instead, which
 * turns a silent stock reservation into either a completed sale or a real
 * cancellation.
 */
export const DEFAULT_PROVIDER_VERIFICATION_AGE_MINUTES = 60

/**
 * How many provider-verification attempts one order gets before the sweep
 * stops calling the gateway for it. Every attempt is an outbound request, and
 * an order the provider keeps answering ambiguously must not be retried hourly
 * forever; after the cap it is reported for manual reconciliation only.
 */
export const MAX_PROVIDER_VERIFICATION_ATTEMPTS = 3

export interface ReconcilePendingOrdersOptions {
   now?: Date
   expiryMinutes?: number
   limit?: number
}

function clampInteger(
   value: number | undefined,
   fallback: number,
   min: number,
   max: number
): number {
   if (value === undefined) return fallback
   if (!Number.isInteger(value) || value < min || value > max) {
      throw new Error('INVALID_RECONCILE_OPTIONS')
   }
   return value
}

type Outcome = 'released' | 'completed' | 'paid' | 'manual'

async function verifyOrderWithProvider(input: {
   orderId: string
   token: string
   amountToman: number
   paymentId: string
}): Promise<Outcome> {
   /* Rial is what the gateway was charged; the stored order amount is Toman.
      An unrepresentable amount cannot be compared with what the provider
      reports, so it is treated exactly like any other ambiguous outcome. */
   if (!isTomanAmount(input.amountToman)) return 'manual'
   const amountRial = tomanToRial(input.amountToman)

   try {
      const paid = await verifyTabapayPayment({
         token: input.token,
         amountRial,
      })

      if (!paid) {
         const released = await releasePendingOrder(
            input.orderId,
            input.paymentId
         )
         return released ? 'released' : 'manual'
      }

      const settled = await completePendingOrder(input.orderId, input.paymentId)
      if (!settled) {
         /* Another request (the real callback) already settled it; it is also
            the one that notified the customer. */
         return 'paid'
      }

      /* Exactly one request moves the order out of `PendingPayment`, so this is
         the one and only confirmation the customer gets. */
      await sendPaidOrderNotification(input.orderId)
      return 'completed'
   } catch (error) {
      /* Transport failure, mismatch or an "error" status: never a failure. */
      console.error('[RECONCILE_VERIFY]', error)
      return 'manual'
   }
}

/**
 * An advisory lock key for one sweep.
 *
 * Two schedulers (GitHub Actions and a Vercel cron) may fire at the same
 * minute. Every order transition is already a compare-and-set, so a double run
 * cannot double-release stock — but it *can* verify the same order with the
 * provider twice, and the second verification of an already-settled payment is
 * an ambiguity nobody wants in the audit log. The lock simply makes the second
 * run a no-op.
 */
const RECONCILE_LOCK_KEY = 'avalunashop:reconcile-pending-orders'

export interface ReconcilePendingOrdersResult {
   cutoffIso: string
   scannedCount: number
   releasedOrderIds: string[]
   skippedPaidOrderIds: string[]
   /** Verified as paid with the provider and completed by this run. */
   completedOrderIds: string[]
   /**
    * Orders whose outcome the provider left ambiguous (unreachable, malformed,
    * mismatched token/amount) or that exhausted their verification attempts.
    * They stay reserved on purpose; a human decides.
    */
   manualReconciliationOrderIds: string[]
   /** `true` when another sweep held the lock and this call did nothing. */
   skippedForConcurrentRun?: boolean
}

/**
 * Settles the `PendingPayment` orders of a shop.
 *
 * Two passes, because the two failure modes are different:
 *
 * 1. **Abandoned before the gateway** (no payment row, only failed rows, or a
 *    stale local `pending:` marker): the reservation is simply released.
 * 2. **Abandoned after the gateway issued a token**: the customer never came
 *    back, but the gateway may have charged them, so a timer must never free
 *    that stock. Older than `DEFAULT_PROVIDER_VERIFICATION_AGE_MINUTES`, the
 *    order is verified against the provider: `true` completes it, a definitive
 *    `false` releases it, anything else stays reserved and is reported.
 *
 * Pass 2 is why this function no longer starves: the two kinds of order are
 * selected by separate queries, so a backlog of token-holding orders can never
 * fill the batch and hide newer ones (previously one `orderBy createdAt asc,
 * take 50` returned the same fifty rows forever).
 */
export async function reconcilePendingOrders(
   options: ReconcilePendingOrdersOptions = {}
): Promise<ReconcilePendingOrdersResult> {
   /* `pg_try_advisory_lock` is session-scoped, and a Prisma transaction pins one
      connection, so the lock is taken for the (short) run and released with the
      transaction. It is not an error to lose the race: the other run is doing
      exactly this work. */
   const lockAcquired = await prisma.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ locked: boolean }[]>`
         SELECT pg_try_advisory_lock(hashtext(${RECONCILE_LOCK_KEY})) AS locked
      `
      /* `pg_try_advisory_lock` answers a real boolean. */
      return row?.locked === true
   })

   if (!lockAcquired) {
      return {
         cutoffIso: new Date(
            (options.now ?? new Date()).getTime() -
               DEFAULT_PENDING_ORDER_EXPIRY_MINUTES * 60_000
         ).toISOString(),
         scannedCount: 0,
         releasedOrderIds: [],
         skippedPaidOrderIds: [],
         completedOrderIds: [],
         manualReconciliationOrderIds: [],
         skippedForConcurrentRun: true,
      }
   }

   const expiryMinutes = clampInteger(
      options.expiryMinutes,
      DEFAULT_PENDING_ORDER_EXPIRY_MINUTES,
      MIN_PENDING_ORDER_EXPIRY_MINUTES,
      MAX_PENDING_ORDER_EXPIRY_MINUTES
   )
   const limit = clampInteger(
      options.limit,
      DEFAULT_RECONCILE_BATCH_SIZE,
      1,
      MAX_RECONCILE_BATCH_SIZE
   )
   const now = options.now ?? new Date()
   const cutoff = new Date(now.getTime() - expiryMinutes * 60_000)
   const verificationCutoff = new Date(
      now.getTime() - DEFAULT_PROVIDER_VERIFICATION_AGE_MINUTES * 60_000
   )

   /* The fields both passes classify on. `amount` is the order's payable, and
      `updatedAt` is the clock for provider-verification attempts on an order
      that has no payment row left in `Processing`. */
   const pendingOrderSelect = {
      id: true,
      isPaid: true,
      payable: true,
      updatedAt: true,
      payments: {
         select: {
            id: true,
            status: true,
            isSuccessful: true,
            refId: true,
         },
      },
   } as const

   interface PendingOrder {
      id: string
      isPaid: boolean
      payable: number
      updatedAt: Date
      payments: {
         id: string
         status: string
         isSuccessful: boolean
         refId: string
      }[]
   }

   const [abandonedOrders, tokenOrders]: [PendingOrder[], PendingOrder[]] =
      await Promise.all([
         /* Pass 1: nothing at the gateway, or only a local initialization marker.
         The `none`/`every` filters run in the database so the batch is spent on
         orders that can actually be released. */
         prisma.order.findMany({
            where: {
               status: 'PendingPayment',
               createdAt: { lte: cutoff },
               payments: {
                  none: { OR: [{ isSuccessful: true }, { status: 'Paid' }] },
               },
            },
            orderBy: { createdAt: 'asc' },
            take: limit,
            select: pendingOrderSelect,
         }),
         /* Pass 2: a real provider token. Oldest first, so a fixed backlog drains
         instead of pinning the window. */
         prisma.order.findMany({
            where: {
               status: 'PendingPayment',
               createdAt: { lte: verificationCutoff },
               payments: {
                  some: {
                     status: 'Processing',
                     NOT: { refId: { startsWith: 'pending:' } },
                  },
               },
            },
            orderBy: { createdAt: 'asc' },
            take: limit,
            select: pendingOrderSelect,
         }),
      ])

   const releasedOrderIds: string[] = []
   const skippedPaidOrderIds: string[] = []
   const completedOrderIds: string[] = []
   const manualReconciliationOrderIds: string[] = []

   async function release(order: PendingOrder) {
      const staleLocalPayment = order.payments.find(
         (payment) =>
            payment.status === 'Processing' &&
            payment.refId.startsWith('pending:')
      )
      const released = await releasePendingOrder(
         order.id,
         staleLocalPayment?.id
      )
      if (released) releasedOrderIds.push(order.id)
   }

   for (const order of abandonedOrders) {
      const hasPaidEvidence =
         order.isPaid ||
         order.payments.some(
            (payment) => payment.isSuccessful || payment.status === 'Paid'
         )
      if (hasPaidEvidence) {
         skippedPaidOrderIds.push(order.id)
         continue
      }

      /* A real token in flight belongs to pass 2, not here. */
      if (
         order.payments.some(
            (payment) =>
               payment.status === 'Processing' &&
               !payment.refId.startsWith('pending:')
         )
      ) {
         continue
      }

      await release(order)
   }

   for (const order of tokenOrders) {
      const payment = order.payments.find(
         (candidate) =>
            candidate.status === 'Processing' &&
            !candidate.refId.startsWith('pending:')
      )
      if (!payment) continue

      const attemptsIntervalMs =
         DEFAULT_PROVIDER_VERIFICATION_AGE_MINUTES * 60_000
      const elapsedMs = now.getTime() - order.updatedAt.getTime()
      const attempts = Math.floor(elapsedMs / attemptsIntervalMs)

      if (attempts >= MAX_PROVIDER_VERIFICATION_ATTEMPTS) {
         /* The provider has had its chances; stop calling it every 15 minutes
            and hand the order to a human. */
         manualReconciliationOrderIds.push(order.id)
         continue
      }

      const outcome = await verifyOrderWithProvider({
         orderId: order.id,
         paymentId: payment.id,
         token: payment.refId,
         amountToman: order.payable,
      })

      switch (outcome) {
         case 'released': {
            releasedOrderIds.push(order.id)
            break
         }
         case 'completed': {
            completedOrderIds.push(order.id)
            break
         }
         case 'paid': {
            skippedPaidOrderIds.push(order.id)
            break
         }
         default: {
            manualReconciliationOrderIds.push(order.id)
         }
      }
   }

   return {
      cutoffIso: cutoff.toISOString(),
      scannedCount: abandonedOrders.length + tokenOrders.length,
      releasedOrderIds,
      skippedPaidOrderIds,
      completedOrderIds,
      manualReconciliationOrderIds,
   }
}

import type { Prisma } from '@/generated/prisma/client'
import { isTomanAmount, tomanToRial } from '@/lib/money'
import { releasePendingOrder } from '@/lib/payments/order-lifecycle'
import {
   isTabapayAmountValid,
   validateTabapayConfiguration,
} from '@/lib/payments/tabapay'
import {
   resolvePaymentAdapter,
   type PaymentAdapter,
} from '@/lib/providers/payment'
import prisma from '@/lib/prisma'
import {
   CHECKOUT_POLICY,
   clientIp,
   consume,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'
import { rejectBannedUser } from '@/lib/user-guard'
import { NextResponse } from 'next/server'

type OrderWithAddress = Prisma.OrderGetPayload<{ include: { address: true } }>

type Reservation =
   | { kind: 'not-payable' }
   | { kind: 'existing-url'; paymentUrl: string }
   | { kind: 'initializing' }
   | { kind: 'amount-invalid' }
   | { kind: 'not-configured' }
   | { kind: 'disabled' }
   | {
        kind: 'created'
        paymentId: string
        order: OrderWithAddress
        amountRial: number
     }

type RejectedReservation = Exclude<Reservation, { kind: 'created' }>

/* Check for an existing transaction before validating current gateway
   configuration. A configuration change must never cancel an order that
   already has a usable payment URL or an in-flight initialization. */
function reservePayment(
   orderId: string,
   userId: string,
   providerId: string
): Promise<Reservation> {
   return prisma.$transaction(async (tx): Promise<Reservation> => {
      /* `pg_advisory_xact_lock` returns `void`, which the pg driver adapter
         cannot deserialize — `$executeRaw` needs no result columns. */
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${orderId}))`

      const order = await tx.order.findFirst({
         where: { id: orderId, userId },
         include: { address: true },
      })
      if (!order || order.isPaid || order.status !== 'PendingPayment') {
         return { kind: 'not-payable' }
      }

      const existingPayment = await tx.payment.findFirst({
         where: { orderId: order.id, status: 'Processing' },
         select: { id: true, refId: true, paymentUrl: true },
      })
      if (existingPayment) {
         if (
            existingPayment.paymentUrl &&
            !existingPayment.refId.startsWith('pending:')
         ) {
            return {
               kind: 'existing-url',
               paymentUrl: existingPayment.paymentUrl,
            }
         }
         return { kind: 'initializing' }
      }

      /* A fractional payable means pre-migration data or a bad write; it must
         never reach the gateway, which only accepts whole Rial. */
      if (!isTomanAmount(order.payable)) return { kind: 'amount-invalid' }
      const amountRial = tomanToRial(order.payable)
      if (!isTabapayAmountValid(amountRial)) return { kind: 'amount-invalid' }

      /* No configuration check here: it reads settings over a *second*
         connection, and doing that inside an open interactive transaction waits
         on the connection the transaction itself is holding — which is exactly
         the five-second expiry this used to hit. The caller checks the
         configuration once, before opening the transaction. */

      /* The provider row was resolved and checked by `resolvePaymentAdapter`
         before this transaction opened; it is passed in rather than looked up
         again, so a row cannot change under the reservation halfway through. */
      const provider = await tx.paymentProvider.findUnique({
         where: { id: providerId },
         select: { id: true, isActive: true },
      })
      if (!provider) return { kind: 'not-configured' }
      if (!provider.isActive) return { kind: 'disabled' }

      const payment = await tx.payment.create({
         data: {
            status: 'Processing',
            refId: `pending:${crypto.randomUUID()}`,
            payable: order.payable,
            providerId: provider.id,
            userId,
            orderId: order.id,
         },
      })
      return { kind: 'created', paymentId: payment.id, order, amountRial }
   })
}

/* A reservation that never reached the gateway. Some outcomes release the
   pending order so the customer can retry with a corrected setup. */
async function respondToRejectedReservation(
   reservation: RejectedReservation,
   orderId: string
): Promise<NextResponse> {
   switch (reservation.kind) {
      case 'not-payable': {
         return NextResponse.json(
            { message: 'ORDER_NOT_PAYABLE' },
            { status: 409 }
         )
      }
      case 'existing-url': {
         return NextResponse.json({ paymentUrl: reservation.paymentUrl })
      }
      case 'initializing': {
         return NextResponse.json(
            { message: 'PAYMENT_ALREADY_INITIALIZED' },
            { status: 202 }
         )
      }
      case 'amount-invalid': {
         await releasePendingOrder(orderId)
         return NextResponse.json(
            { message: 'TABAPAY_AMOUNT_OUT_OF_RANGE' },
            { status: 400 }
         )
      }
      case 'not-configured': {
         await releasePendingOrder(orderId)
         return NextResponse.json(
            { message: 'TABAPAY_NOT_CONFIGURED' },
            { status: 503 }
         )
      }
      case 'disabled': {
         await releasePendingOrder(orderId)
         return NextResponse.json(
            { message: 'PAYMENT_PROVIDER_DISABLED' },
            { status: 503 }
         )
      }
   }
}

/* Once the external create request has started, its outcome may be unknown
   (for example a timeout after the provider created a token). Keep the
   reservation in that case; releasing it could permit an untracked late
   payment against stock that has already been resold. */
async function handleCreateFailure(
   error: unknown,
   orderId: string | undefined,
   paymentId: string | undefined,
   gatewayRequestStarted: boolean
): Promise<NextResponse> {
   console.error('[TABAPAY_CREATE]', error)

   const definitiveCreateRejection =
      error instanceof Error &&
      error.message.startsWith('TABAPAY_CREATE_REJECTED:')
   if (orderId && (!gatewayRequestStarted || definitiveCreateRejection)) {
      await releasePendingOrder(orderId, paymentId).catch(
         (releaseError: unknown) => {
            console.error('[TABAPAY_RELEASE]', releaseError)
         }
      )
   }

   const pendingReconciliation =
      gatewayRequestStarted && !definitiveCreateRejection
   return NextResponse.json(
      {
         message: pendingReconciliation
            ? 'PAYMENT_INITIALIZATION_PENDING_RECONCILIATION'
            : 'PAYMENT_INITIALIZATION_FAILED',
      },
      { status: pendingReconciliation ? 202 : 502 }
   )
}

/**
 * Decide which adapter serves this shop, and whether it is usable right now.
 *
 * An unusable gateway is answered here rather than inside `POST` for two reasons:
 * it keeps the handler readable, and it puts the one interesting rule — a
 * customer who already has a redirect still gets it, even after the merchant key
 * broke — next to the code that applies it instead of buried in a `catch`.
 */
async function prepareAdapter(
   orderId: string,
   userId: string
): Promise<
   | {
        kind: 'ready'
        resolved: { adapter: PaymentAdapter; providerId: string }
     }
   | { kind: 'rejected'; response: NextResponse }
> {
   /* Which adapter serves this shop is a stored row. `null` means no active
      provider with a registered adapter — a configuration error, not a reason to
      create one (creating by title once produced a second, credential-less
      provider that shadowed the configured one). */
   const resolved = await resolvePaymentAdapter()
   if (!resolved) {
      return {
         kind: 'rejected',
         response: NextResponse.json(
            { message: 'PAYMENT_NOT_CONFIGURED' },
            { status: 503 }
         ),
      }
   }

   /* The gateway's own configuration check still runs for `tabapay`, so a missing
      or unreadable merchant key keeps answering the same code it always did. The
      fake has no credentials to validate. */
   if (resolved.adapter.code !== 'tabapay') return { kind: 'ready', resolved }

   try {
      await validateTabapayConfiguration()

      return { kind: 'ready', resolved }
   } catch {
      /* A redirect created before the configuration broke is still good.
         Returning it means a reload does not fail on a fault that only affects
         *new* transactions. */
      const reusable = await prisma.payment.findFirst({
         where: { orderId, userId, isSuccessful: false, status: 'Processing' },
         select: { paymentUrl: true, refId: true },
      })

      if (reusable?.paymentUrl && !reusable.refId.startsWith('pending:')) {
         return {
            kind: 'rejected',
            response: NextResponse.json({ paymentUrl: reusable.paymentUrl }),
         }
      }

      /* The existing code and message, unchanged: a client already branches on
         `TABAPAY_NOT_CONFIGURED`, and a generic replacement would be a silent API
         break for a fault that has nothing to do with fakes. */
      return {
         kind: 'rejected',
         response: NextResponse.json(
            { message: 'TABAPAY_NOT_CONFIGURED' },
            { status: 503 }
         ),
      }
   }
}

export async function POST(req: Request) {
   let orderId: string | undefined
   let paymentId: string | undefined
   let gatewayRequestStarted = false

   try {
      const userId = req.headers.get('X-USER-ID')
      if (!userId) {
         return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })
      }

      const verdict = await consume(
         limitKey('tabapay-post', clientIp(req), userId),
         CHECKOUT_POLICY
      )
      if (!verdict.allowed) return tooManyRequests(verdict.retryAfterSeconds)

      const banned = await rejectBannedUser(userId)
      if (banned) return banned

      /* A malformed body is the caller's mistake: it must answer 400, not fall
         through to the gateway-failure path, which reports 502 and hides the
         real cause. */
      let body: unknown
      try {
         body = await req.json()
      } catch {
         return NextResponse.json({ message: 'INVALID_JSON' }, { status: 400 })
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
         return NextResponse.json({ message: 'INVALID_JSON' }, { status: 400 })
      }

      const requestedOrderId = (body as { orderId?: unknown }).orderId
      orderId =
         typeof requestedOrderId === 'string' ? requestedOrderId : undefined
      if (!orderId) {
         return NextResponse.json(
            { message: 'ORDER_ID_REQUIRED' },
            { status: 400 }
         )
      }

      const orderSnapshot = await prisma.order.findFirst({
         where: { id: orderId, userId },
         include: { address: true },
      })
      if (!orderSnapshot) {
         return NextResponse.json(
            { message: 'ORDER_NOT_FOUND' },
            { status: 404 }
         )
      }
      if (orderSnapshot.isPaid || orderSnapshot.status !== 'PendingPayment') {
         return NextResponse.json(
            { message: 'ORDER_NOT_PAYABLE' },
            { status: 409 }
         )
      }

      const prepared = await prepareAdapter(orderId, userId)
      if (prepared.kind !== 'ready') return prepared.response
      const resolved = prepared.resolved

      const reservation = await reservePayment(orderId, userId, resolved.providerId)
      if (reservation.kind !== 'created') {
         return await respondToRejectedReservation(reservation, orderId)
      }

      paymentId = reservation.paymentId
      gatewayRequestStarted = true
      const result = await resolved.adapter.create({
         amountRial: reservation.amountRial,
         orderNumber: reservation.order.number,
         mobile: reservation.order.address?.phone,
      })

      await prisma.payment.update({
         where: { id: paymentId },
         data: { refId: result.token, paymentUrl: result.paymentUrl },
      })

      return NextResponse.json({ paymentUrl: result.paymentUrl })
   } catch (error) {
      return handleCreateFailure(
         error,
         orderId,
         paymentId,
         gatewayRequestStarted
      )
   }
}

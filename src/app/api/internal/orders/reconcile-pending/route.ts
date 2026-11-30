import { reconcilePendingOrders } from '@/lib/payments/reconcile-pending-orders'
import { NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'

function extractCronToken(req: Request): string | null {
   const bearer = req.headers.get('authorization')
   if (bearer?.startsWith('Bearer ')) {
      return bearer.slice('Bearer '.length).trim()
   }
   return req.headers.get('x-cron-secret')?.trim() ?? null
}

function secretsMatch(expected: string, provided: string): boolean {
   const expectedBuf = Buffer.from(expected, 'utf8')
   const providedBuf = Buffer.from(provided, 'utf8')
   if (expectedBuf.length !== providedBuf.length) return false
   return timingSafeEqual(expectedBuf, providedBuf)
}

export async function POST(req: Request) {
   return reconcile(req)
}

/* Vercel Cron issues GET requests with the same bearer header, so both verbs
   run the same authenticated handler. */
export const GET = POST

async function reconcile(req: Request) {
   const configuredSecret = process.env.CRON_SECRET?.trim() ?? ''
   if (configuredSecret.length < 16) {
      return NextResponse.json(
         { message: 'CRON_SECRET_NOT_CONFIGURED' },
         { status: 503, headers: { 'Cache-Control': 'no-store' } }
      )
   }

   const providedSecret = extractCronToken(req)
   if (!providedSecret || !secretsMatch(configuredSecret, providedSecret)) {
      return NextResponse.json(
         { message: 'UNAUTHORIZED' },
         { status: 401, headers: { 'Cache-Control': 'no-store' } }
      )
   }

   let body: { expiryMinutes?: number; limit?: number } = {}
   const rawBody = await req.text()
   if (rawBody.trim().length > 0) {
      try {
         const parsed = JSON.parse(rawBody) as
            { expiryMinutes?: number; limit?: number } | unknown[] | null
         if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return NextResponse.json(
               { message: 'INVALID_RECONCILE_OPTIONS' },
               { status: 400, headers: { 'Cache-Control': 'no-store' } }
            )
         }
         body = parsed
      } catch {
         return NextResponse.json(
            { message: 'INVALID_RECONCILE_OPTIONS' },
            { status: 400, headers: { 'Cache-Control': 'no-store' } }
         )
      }
   }

   const startedAt = Date.now()

   try {
      const result = await reconcilePendingOrders({
         expiryMinutes: body.expiryMinutes,
         limit: body.limit,
      })

      /* One structured line per run, always — not only on failure. An operator
         watching the log can see the sweep is alive, and the run that finds
         stuck orders is the only place those ids are ever surfaced. */
      console.info(
         JSON.stringify({
            event: 'reconcile_completed',
            severity:
               result.manualReconciliationOrderIds.length > 0
                  ? 'warning'
                  : 'info',
            durationMs: Date.now() - startedAt,
            scannedCount: result.scannedCount,
            skippedForConcurrentRun: result.skippedForConcurrentRun === true,
            releasedCount: result.releasedOrderIds.length,
            /* Orders the sweep proved paid with the provider after the customer
               never returned: they left `PendingPayment` without a callback. */
            completedCount: result.completedOrderIds.length,
            completedOrderIds: result.completedOrderIds,
            manualReconciliationOrderIds: result.manualReconciliationOrderIds,
         })
      )

      return NextResponse.json(result, {
         status: 200,
         headers: { 'Cache-Control': 'no-store' },
      })
   } catch (error) {
      if (
         error instanceof Error &&
         error.message === 'INVALID_RECONCILE_OPTIONS'
      ) {
         return NextResponse.json(
            { message: 'INVALID_RECONCILE_OPTIONS' },
            { status: 400, headers: { 'Cache-Control': 'no-store' } }
         )
      }
      /* The scheduled workflow fails on a 5xx, which is what turns this into a
         GitHub Actions notification; the JSON line carries the reason. */
      console.error(
         JSON.stringify({
            event: 'reconcile_failed',
            severity: 'error',
            durationMs: Date.now() - startedAt,
            errorCode: error instanceof Error ? error.message : 'UNKNOWN_ERROR',
         })
      )
      return NextResponse.json(
         { message: 'INTERNAL_ERROR' },
         { status: 500, headers: { 'Cache-Control': 'no-store' } }
      )
   }
}

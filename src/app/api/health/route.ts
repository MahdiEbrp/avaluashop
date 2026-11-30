import prisma from '@/lib/prisma'
import {
   HEALTH_POLICY,
   clientIp,
   consume,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'
import { isSharedSessionStoreConfigured } from '@/lib/session-store'
import { NextResponse } from 'next/server'

/**
 * Liveness + readiness probe.
 *
 * Public on purpose: an uptime monitor has no session. Rate-limited per client
 * IP so an unauthenticated flood cannot exhaust the PostgreSQL connection pool.
 *
 * `sessionStore: "per-instance"` is the alertable signal described in
 * `lib/session-store`: the app is serving, but logins will not survive a
 * multi-instance deployment. It is reported, not failed, because a shop that
 * answers is more useful than one that does not.
 */
export async function GET(req?: Request) {
   if (req) {
      const verdict = await consume(
         limitKey('health-route', clientIp(req), 'probe'),
         HEALTH_POLICY
      )
      if (!verdict.allowed) return tooManyRequests(verdict.retryAfterSeconds)
   }

   const startedAt = Date.now()

   try {
      await prisma.$queryRaw`SELECT 1`

      return NextResponse.json(
         {
            status: 'success',
            database: 'reachable',
            latencyMs: Date.now() - startedAt,
            sessionStore: isSharedSessionStoreConfigured()
               ? 'shared'
               : 'per-instance',
         },
         { headers: { 'Cache-Control': 'no-store' } }
      )
   } catch (error) {
      console.error('[HEALTH]', error)

      return NextResponse.json(
         { status: 'fail', database: 'unreachable' },
         { status: 503, headers: { 'Cache-Control': 'no-store' } }
      )
   }
}

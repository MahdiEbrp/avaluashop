import prisma from '@/lib/prisma'
import {
   HEALTH_POLICY,
   clientIp,
   consume,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'
import { NextResponse } from 'next/server'

/**
 * Liveness + readiness probe.
 *
 * Public on purpose: an uptime monitor has no session. Rate-limited per client
 * IP so an unauthenticated flood cannot exhaust the PostgreSQL connection pool.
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

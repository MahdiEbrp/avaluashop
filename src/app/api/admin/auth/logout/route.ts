import { observeRouteHandler } from '@/lib/observability/errors'
import { terminateSession } from '@/lib/session'
import { NextResponse } from 'next/server'

/**
 * Ends the admin session via POST and revokes presented session tokens.
 * GET is explicitly rejected with 405 to prevent cross-site logout CSRF.
 */
export async function POST(req: Request) {
   /* A session-store outage here would otherwise 500 with no line of its
      own; `terminateSession` handles its own known failures. */
   return await observeRouteHandler(() => terminateSession(req, 'admin'))
}

export function GET() {
   return NextResponse.json(
      { status: 'fail', message: 'METHOD_NOT_ALLOWED' },
      { status: 405, headers: { Allow: 'POST', 'Cache-Control': 'no-store' } }
   )
}

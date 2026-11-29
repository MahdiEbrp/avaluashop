import { terminateSession } from '@/lib/session'
import { NextResponse } from 'next/server'

/**
 * Ends the storefront session via POST and revokes presented session tokens.
 * GET is explicitly rejected with 405 so cross-site top-level navigations or
 * `<img>` tags can never force-logout a customer.
 */
export async function POST(req: Request) {
   return await terminateSession(req, 'user')
}

export function GET() {
   return NextResponse.json(
      { status: 'fail', message: 'METHOD_NOT_ALLOWED' },
      { status: 405, headers: { Allow: 'POST', 'Cache-Control': 'no-store' } }
   )
}

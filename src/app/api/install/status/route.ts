import { installStatusPayload } from '@/lib/install'
import { NextResponse } from 'next/server'

/* Never cached: the whole point of this endpoint is to tell a client which
   state the deployment is in *now*. */
export const dynamic = 'force-dynamic'

/**
 * `GET /api/install/status`
 *
 * Reports the server's view of the installation. It is deliberately public —
 * the wizard and the storefront guard both need it before there is any account
 * to authenticate with — and it exposes nothing that is not already visible:
 * the state, the app version, and whether an SMTP password is stored. No
 * address, no host, no credential.
 *
 * The endpoint can never change state; only `POST /api/install/complete` can.
 */
export async function GET() {
   const payload = await installStatusPayload()

   return NextResponse.json(payload, {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
   })
}

import prisma from '@/lib/prisma'
import { forbidden, requirePermission } from '@/lib/require-permission'
import { NextResponse } from 'next/server'

/**
 * The credential state of the caller's own account.
 *
 * The security tab renders one of two forms — "set a first password" or "change
 * the current one" — and the difference is a single boolean. It lives here
 * rather than in the user page's payload for two reasons: the page's `select`
 * stays free of credential columns (the test that guards that is older than this
 * endpoint), and the answer is only needed on one tab, by the one person whose
 * account it describes.
 *
 * The caller can only ever ask about themselves. There is no `userId` parameter:
 * an endpoint that answered this for an arbitrary id would tell an operator which
 * colleagues have no password, which is a shortlist for guessing.
 */
export async function GET(req: Request) {
   const actor = await requirePermission(req, 'users', 'read')
   if (!actor) return forbidden()

   try {
      const account = await prisma.user.findUnique({
         where: { id: actor.id },
         select: { passwordHash: true, recoveryCodesCreatedAt: true },
      })
      if (!account) return NextResponse.json({ status: 'missing' }, { status: 404 })

      return NextResponse.json({
         hasPassword: Boolean(account.passwordHash),
         /* A date, never the digests — enough for the panel to say whether the
            sheet the operator holds is the current one. */
         recoveryCodesCreatedAt: account.recoveryCodesCreatedAt?.toISOString() ?? null,
      })
   } catch (error) {
      console.error('[ADMIN_CREDENTIAL_STATE]', error)

      return NextResponse.json({ status: 'error' }, { status: 500 })
   }
}

import prisma from '@/lib/prisma'
import {
   AUTH_VERIFY_IP_POLICY,
   clientIp,
   consume,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'
import { UNSUBSCRIBE_TOKEN_PATTERN } from '@/lib/unsubscribe'
import { rejectBannedUser } from '@/lib/user-guard'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

/**
 * Only a CSPRNG token is accepted (see `lib/unsubscribe`): the column's
 * `cuid()` default is enumerable, so a legacy cuid link is rejected with 400
 * before it can reach a query.
 */
const unsubscribeSchema = z.object({
   emailUnsubscribeToken: z.string().trim().regex(UNSUBSCRIBE_TOKEN_PATTERN, {
      message: 'INVALID_UNSUBSCRIBE_TOKEN',
   }),
})

export async function POST(req: Request) {
   try {
      const userId = req.headers.get('X-USER-ID')

      if (!userId) {
         return new NextResponse('Unauthorized', { status: 401 })
      }

      const banned = await rejectBannedUser(userId)
      if (banned) return banned

      const user = await prisma.user.update({
         where: {
            id: userId,
         },
         data: {
            isEmailSubscribed: true,
         },
         select: {
            email: true,
            isEmailSubscribed: true,
         },
      })

      return NextResponse.json({
         email: user.email,
         isEmailSubscribed: user.isEmailSubscribed,
      })
   } catch (error) {
      console.error('[SUBSCRIPTION]', error)
      return new NextResponse('Internal error', { status: 500 })
   }
}

export async function DELETE(req: Request) {
   const verdict = await consume(
      limitKey('email-unsubscribe', clientIp(req), 'token'),
      AUTH_VERIFY_IP_POLICY
   )
   if (!verdict.allowed) return tooManyRequests(verdict.retryAfterSeconds)

   try {
      const { emailUnsubscribeToken } = unsubscribeSchema.parse(
         await req.json()
      )

      const user = await prisma.user.update({
         where: {
            emailUnsubscribeToken,
         },
         data: {
            isEmailSubscribed: false,
         },
         select: {
            email: true,
            isEmailSubscribed: true,
         },
      })

      return NextResponse.json({
         email: user.email,
         isEmailSubscribed: user.isEmailSubscribed,
      })
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_UNSUBSCRIBE_TOKEN' },
            { status: 400 }
         )
      }
      /* An unknown (or rotated) token is a missing resource, not a server
         fault: Prisma answers `P2025` and the caller must see 404. */
      if (
         typeof error === 'object' &&
         error !== null &&
         'code' in error &&
         error.code === 'P2025'
      ) {
         return NextResponse.json(
            { message: 'UNSUBSCRIBE_TOKEN_NOT_FOUND' },
            { status: 404 }
         )
      }
      console.error('[SUBSCRIPTION]', error)
      return new NextResponse('Internal error', { status: 500 })
   }
}

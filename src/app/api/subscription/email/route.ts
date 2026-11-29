import prisma from '@/lib/prisma'
import {
   AUTH_VERIFY_IP_POLICY,
   clientIp,
   consume,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'
import { rejectBannedUser } from '@/lib/user-guard'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

const unsubscribeSchema = z.object({
   emailUnsubscribeToken: z.string().trim().min(1).max(128),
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
      console.error('[SUBSCRIPTION]', error)
      return new NextResponse('Internal error', { status: 500 })
   }
}

import prisma from '@/lib/prisma'
import { shapeCartForClient } from '@/lib/cart'
import {
   USER_WRITE_POLICY,
   clientIp,
   consume,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'
import { rejectBannedUser } from '@/lib/user-guard'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

const profilePatchSchema = z.object({
   name: z.string().trim().min(1).max(120),
})

export async function GET(req: Request) {
   try {
      const userId = req.headers.get('X-USER-ID')

      if (!userId) {
         return new NextResponse('Unauthorized', { status: 401 })
      }

      const user = await prisma.user.findUnique({
         where: { id: userId, isEmailVerified: true },
         include: {
            cart: {
               include: {
                  items: {
                     include: {
                        product: true,
                        /* Variant snapshot so cart consumers (state/Cart,
                           mini cart, cart page) can key lines by
                           product+variant without a second round trip. */
                        variant: {
                           include: {
                              optionValues: {
                                 include: {
                                    optionValue: { select: { value: true } },
                                 },
                              },
                           },
                        },
                     },
                  },
               },
            },
            addresses: true,
            wishlist: true,
         },
      })

      if (!user) {
         return NextResponse.json(
            {
               status: 'fail',
               message: 'PROFILE_UNAVAILABLE',
               detail: 'The account is missing or its email is unverified.',
            },
            { status: 403 }
         )
      }

      if (user.isBanned) {
         return NextResponse.json(
            { status: 'fail', message: 'ACCOUNT_BANNED' },
            { status: 403, headers: { 'Cache-Control': 'no-store' } }
         )
      }

      return NextResponse.json({
         phone: user.phone,
         email: user.email,
         name: user.name,
         birthday: user.birthday,
         addresses: user.addresses,
         wishlist: user.wishlist,
         /* Same flat variant snapshot the /api/cart responses ship. */
         cart: shapeCartForClient(user.cart),
      })
   } catch (error) {
      console.error('[PROFILE_GET]', error)
      return new NextResponse('Internal error', { status: 500 })
   }
}

export async function PATCH(req: Request) {
   const userId = req.headers.get('X-USER-ID')
   if (!userId) {
      return new NextResponse('Unauthorized', { status: 401 })
   }

   const verdict = await consume(
      limitKey('profile-patch', clientIp(req), userId),
      USER_WRITE_POLICY
   )
   if (!verdict.allowed) return tooManyRequests(verdict.retryAfterSeconds)

   try {
      const banned = await rejectBannedUser(userId)
      if (banned) return banned

      const { name } = profilePatchSchema.parse(await req.json())
      const updated = await prisma.user.update({
         where: { id: userId },
         data: { name },
         select: { name: true, email: true, phone: true },
      })

      return NextResponse.json(updated, {
         headers: { 'Cache-Control': 'private, no-store' },
      })
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_PROFILE_UPDATE' },
            { status: 400 }
         )
      }
      console.error('[PROFILE_PATCH]', error)
      return new NextResponse('Internal error', { status: 500 })
   }
}

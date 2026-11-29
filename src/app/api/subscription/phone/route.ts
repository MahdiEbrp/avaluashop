import prisma from '@/lib/prisma'
import { rejectBannedUser } from '@/lib/user-guard'
import { NextResponse } from 'next/server'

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
            isPhoneSubscribed: true,
         },
         select: {
            phone: true,
            isPhoneSubscribed: true,
         },
      })

      return NextResponse.json({
         phone: user.phone,
         isPhoneSubscribed: user.isPhoneSubscribed,
      })
   } catch (error) {
      console.error('[SUBSCRIPTION]', error)
      return new NextResponse('Internal error', { status: 500 })
   }
}

export async function DELETE(req: Request) {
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
            isPhoneSubscribed: false,
         },
         select: {
            phone: true,
            isPhoneSubscribed: true,
         },
      })

      return NextResponse.json({
         phone: user.phone,
         isPhoneSubscribed: user.isPhoneSubscribed,
      })
   } catch (error) {
      console.error('[SUBSCRIPTION]', error)
      return new NextResponse('Internal error', { status: 500 })
   }
}

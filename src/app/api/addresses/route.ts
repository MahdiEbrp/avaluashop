import prisma from '@/lib/prisma'
import { rejectBannedUser } from '@/lib/user-guard'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

const MAX_ADDRESSES_PER_USER = 20

const addressSchema = z.object({
   city: z.string().trim().min(1).max(80),
   address: z.string().trim().min(1).max(500),
   phone: z.string().trim().min(3).max(32),
   postalCode: z.string().trim().min(3).max(20),
})

export async function GET(req: Request) {
   try {
      const userId = req.headers.get('X-USER-ID')

      if (!userId) {
         return new NextResponse('Unauthorized', { status: 401 })
      }

      const addresses = await prisma.address.findMany({
         where: {
            userId,
         },
      })

      return NextResponse.json(addresses)
   } catch (error) {
      console.error('[ADDRESSES_GET]', error)
      return new NextResponse('Internal error', { status: 500 })
   }
}

export async function POST(req: Request) {
   try {
      const userId = req.headers.get('X-USER-ID')

      if (!userId) {
         return new NextResponse('Unauthorized', { status: 401 })
      }

      const banned = await rejectBannedUser(userId)
      if (banned) return banned

      const { address, city, phone, postalCode } = addressSchema.parse(
         await req.json()
      )

      const count = await prisma.address.count({ where: { userId } })
      if (count >= MAX_ADDRESSES_PER_USER) {
         return NextResponse.json(
            { message: 'ADDRESS_LIMIT_REACHED' },
            { status: 409 }
         )
      }

      const object = await prisma.address.create({
         data: {
            user: {
               connect: {
                  id: userId,
               },
            },
            city,
            address,
            phone,
            postalCode,
         },
      })

      return NextResponse.json(object)
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_ADDRESS' },
            { status: 400 }
         )
      }
      console.error('[ADDRESS_POST]', error)
      return new NextResponse('Internal error', { status: 500 })
   }
}

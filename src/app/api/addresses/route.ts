import {
   type AddressInput,
   addressFieldIssues,
   addressInputSchema,
   MAX_ADDRESSES_PER_USER,
} from '@/lib/address'
import prisma from '@/lib/prisma'
import { rejectBannedUser } from '@/lib/user-guard'
import { NextResponse } from 'next/server'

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

/**
 * Parse + normalize a request body. A rejection is returned as a ready
 * `NextResponse` (same pattern as the checkout route), so the handler has one
 * branch and the field errors reach the client unchanged.
 */
async function readAddressInput(
   req: Request
): Promise<AddressInput | NextResponse> {
   let body: unknown
   try {
      body = await req.json()
   } catch {
      return NextResponse.json({ message: 'INVALID_ADDRESS' }, { status: 400 })
   }

   const parsed = addressInputSchema.safeParse(body)
   if (!parsed.success) {
      return NextResponse.json(
         {
            message: 'INVALID_ADDRESS',
            fields: addressFieldIssues(parsed.error.issues),
         },
         { status: 400 }
      )
   }

   return parsed.data
}

export async function POST(req: Request) {
   try {
      const userId = req.headers.get('X-USER-ID')

      if (!userId) {
         return new NextResponse('Unauthorized', { status: 401 })
      }

      const banned = await rejectBannedUser(userId)
      if (banned) return banned

      const parsed = await readAddressInput(req)
      if (parsed instanceof NextResponse) return parsed
      const { address, city, phone, postalCode } = parsed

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
      /* The body is parsed and validated by `readAddressInput` before this
         point, so a `SyntaxError`/`ZodError` here can only come from Prisma —
         treating it as a client error would hide a real database fault. */
      console.error('[ADDRESS_POST]', error)
      return new NextResponse('Internal error', { status: 500 })
   }
}

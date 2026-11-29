import { addressFieldIssues, addressInputSchema } from '@/lib/address'
import prisma from '@/lib/prisma'
import { rejectBannedUser } from '@/lib/user-guard'
import { NextResponse } from 'next/server'

/**
 * One saved address, scoped to its owner.
 *
 * The previous version resolved the row with `findUnique({ where: { id } })`,
 * so any signed-in customer who guessed or was shown an id could read — and,
 * once the write routes landed, would have been able to edit or delete —
 * somebody else's address. Every query here carries `userId` in the `where`
 * clause, which makes a foreign id indistinguishable from a missing one (404),
 * so the response cannot be used to probe which ids exist.
 */

type RouteContext = Readonly<{ params: Promise<{ addressId: string }> }>

function unauthorized() {
   return new NextResponse('Unauthorized', { status: 401 })
}

function missingAddressId() {
   return new NextResponse('addressId is required', { status: 400 })
}

function notFound() {
   return NextResponse.json(
      { message: 'ADDRESS_NOT_FOUND' },
      { status: 404 }
   )
}

async function readBody(req: Request) {
   try {
      return { ok: true as const, value: (await req.json()) as unknown }
   } catch {
      return { ok: false as const }
   }
}

export async function GET(req: Request, { params }: RouteContext) {
   const { addressId } = await params

   try {
      const userId = req.headers.get('X-USER-ID')

      if (!userId) return unauthorized()
      if (!addressId) return missingAddressId()

      /* `findFirst` with both keys: `findUnique` cannot express "id AND owner"
         unless the pair is a schema-level unique constraint. */
      const address = await prisma.address.findFirst({
         where: { id: addressId, userId },
      })
      if (!address) return notFound()

      return NextResponse.json(address, {
         headers: { 'Cache-Control': 'private, no-store' },
      })
   } catch (error) {
      console.error('[ADDRESS_GET]', error)
      return new NextResponse('Internal error', { status: 500 })
   }
}

export async function PATCH(req: Request, { params }: RouteContext) {
   const { addressId } = await params

   try {
      const userId = req.headers.get('X-USER-ID')
      if (!userId) return unauthorized()
      if (!addressId) return missingAddressId()

      const banned = await rejectBannedUser(userId)
      if (banned) return banned

      const body = await readBody(req)
      if (!body.ok) {
         return NextResponse.json(
            { message: 'INVALID_ADDRESS' },
            { status: 400 }
         )
      }

      const parsed = addressInputSchema.safeParse(body.value)
      if (!parsed.success) {
         return NextResponse.json(
            {
               message: 'INVALID_ADDRESS',
               fields: addressFieldIssues(parsed.error.issues),
            },
            { status: 400 }
         )
      }

      /* `updateMany` is the atomic ownership check: a foreign id matches zero
         rows and nothing is written, even under a concurrent delete. */
      const updated = await prisma.address.updateMany({
         where: { id: addressId, userId },
         data: parsed.data,
      })
      if (updated.count !== 1) return notFound()

      const address = await prisma.address.findFirst({
         where: { id: addressId, userId },
      })

      return NextResponse.json(address, {
         headers: { 'Cache-Control': 'private, no-store' },
      })
   } catch (error) {
      /* Validation happens above; anything thrown here is a database fault, so
         it must surface as a 500 rather than a client-side 400. */
      console.error('[ADDRESS_PATCH]', error)
      return new NextResponse('Internal error', { status: 500 })
   }
}

export async function DELETE(req: Request, { params }: RouteContext) {
   const { addressId } = await params

   try {
      const userId = req.headers.get('X-USER-ID')
      if (!userId) return unauthorized()
      if (!addressId) return missingAddressId()

      const banned = await rejectBannedUser(userId)
      if (banned) return banned

      /* Past orders keep `addressId` nullable with `onDelete: SetNull`, so a
         customer can tidy their address book without touching order history. */
      const deleted = await prisma.address.deleteMany({
         where: { id: addressId, userId },
      })
      if (deleted.count !== 1) return notFound()

      return NextResponse.json({ deleted: true })
   } catch (error) {
      console.error('[ADDRESS_DELETE]', error)
      return new NextResponse('Internal error', { status: 500 })
   }
}

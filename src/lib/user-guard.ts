import prisma from '@/lib/prisma'
import { NextResponse } from 'next/server'

/**
 * Verifies that a customer account has not been banned by an administrator.
 * Returns a 403 response when `isBanned` is true, or `null` when allowed.
 */
export async function rejectBannedUser(
   userId: string
): Promise<NextResponse | null> {
   const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { isBanned: true },
   })

   if (user?.isBanned) {
      return NextResponse.json(
         { status: 'fail', message: 'ACCOUNT_BANNED' },
         { status: 403, headers: { 'Cache-Control': 'no-store' } }
      )
   }

   return null
}

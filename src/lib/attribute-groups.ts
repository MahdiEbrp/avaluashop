import prisma from '@/lib/prisma'
import { NextResponse } from 'next/server'

/**
 * Shared validation for the `groupId` an attribute carries.
 *
 * A dangling `groupId` reaches Prisma as a foreign-key violation, which
 * surfaces as a 500 and a stack trace in the log. Checking first turns the
 * same mistake into a 422 with a code the form can translate — «این بخش
 * وجود ندارد» rather than «خطای نامشخص».
 *
 * Returns a response when the group does not exist, or `null` to continue.
 */
export async function verifyGroupExists(
   groupId: string | null | undefined
): Promise<NextResponse | null> {
   if (groupId === null || groupId === undefined) return null

   const group = await prisma.attributeGroup.findUnique({
      where: { id: groupId },
      select: { id: true },
   })

   if (group) return null

   return NextResponse.json(
      { message: 'ATTRIBUTE_GROUP_NOT_FOUND' },
      { status: 422 }
   )
}

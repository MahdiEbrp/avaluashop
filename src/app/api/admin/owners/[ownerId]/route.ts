import { adminOnly } from '@/lib/admin-scope'
import { forbidden, requirePermission } from '@/lib/require-permission'
import prisma from '@/lib/prisma'
import { revokeSubjectSessions } from '@/lib/session-store'
import { getErrorResponse } from '@/lib/utils'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

const schema = z
   .object({
      name: z.string().trim().max(120).nullable(),
      email: z.email().trim().max(200),
      phone: z.string().trim().max(32).nullable(),
   })
   .strict()
export async function PATCH(
   req: Request,
   { params }: Readonly<{ params: Promise<{ ownerId: string }> }>
) {
   const actor = await requirePermission(req, 'users', 'write')
   if (!actor) return forbidden()
   const { ownerId } = await params
   if (actor.id !== ownerId) return getErrorResponse(403, 'FORBIDDEN')
   try {
      const input = schema.parse(await req.json())
      /* Scoped to administrators: `ownerId` arrives from the URL, and without
         the filter a customer id would be accepted here and rewritten. */
      const current = await prisma.user.findFirst({
         where: { id: ownerId, ...adminOnly() },
         select: { email: true, phone: true },
      })
      if (!current) return getErrorResponse(404, 'OWNER NOT FOUND')
      const email = input.email.toLowerCase()
      const phone = input.phone || null
      if (email !== current.email || phone !== current.phone)
         await revokeSubjectSessions('admin', ownerId)
      const owner = await prisma.user.update({
         where: { id: ownerId },
         data: {
            name: input.name || null,
            email,
            phone,
            ...(email === current.email
               ? {}
               : {
                    passwordResetHash: null,
                    passwordResetExpiresAt: null,
                    otpHash: null,
                    otpExpiresAt: null,
                    otpAttempts: 0,
                 }),
         },
         select: { id: true, name: true, email: true, phone: true },
      })
      if (email !== current.email || phone !== current.phone)
         await revokeSubjectSessions('admin', ownerId)
      return NextResponse.json(owner)
   } catch (error) {
      if (error instanceof ZodError || error instanceof SyntaxError)
         return getErrorResponse(400, 'INVALID OWNER')
      if (
         error &&
         typeof error === 'object' &&
         'code' in error &&
         error.code === 'P2002'
      )
         return getErrorResponse(409, 'EMAIL OR PHONE ALREADY IN USE')
      console.error('[OWNER_UPDATE]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

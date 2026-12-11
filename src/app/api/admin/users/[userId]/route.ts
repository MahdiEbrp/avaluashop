import { accessRefusal, type AccessChange } from '@/lib/admin/access-rules'
import { recordAudit } from '@/lib/audit'
import prisma from '@/lib/prisma'
import { requirePermission, forbidden } from '@/lib/require-permission'
import { revokeSubjectSessions } from '@/lib/session-store'
import { getErrorResponse } from '@/lib/utils'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

/**
 * Admin user record. The panel can rename, re-contact, ban and remove a
 * customer — but never read an OTP or a session token, so the payload is
 * built from an explicit `select` rather than `omit`.
 */
/**
 * The contact fields, from the shared rule (`lib/admin/user-contact`).
 *
 * This schema used to require `email` and `phone` outright, which made a
 * customer who has only a phone number unsaveable — the exact case this store
 * sees most, since customers sign in with an OTP to their mobile. The rule is
 * now "at least one way to reach them", and the form imports the same object.
 */
const userPatch = z
   .object({
      name: z.string().min(1).max(120).optional(),
      email: z.email().max(200).optional(),
      phone: z
         .string()
         .regex(/^09\d{9}$/)
         .optional(),
      isBanned: z.boolean().optional(),
   })
   .refine((value) => Object.keys(value).length > 0, {
      message: 'At least one field is required',
   })
   /* Three ways to satisfy it, and two are exercised by the same test: neither
      field sent, only one sent, both sent. */
   .refine((value) => !('email' in value) || !('phone' in value) || Boolean(value.email || value.phone), {
      message: 'At least one of email or phone is required',
   })

const userSelect = {
   id: true,
   name: true,
   email: true,
   phone: true,
   birthday: true,
   isBanned: true,
   isEmailVerified: true,
   isPhoneVerified: true,
   isEmailSubscribed: true,
   isPhoneSubscribed: true,
   referralCode: true,
   createdAt: true,
   updatedAt: true,
} as const

type RouteContext = Readonly<{ params: Promise<{ userId: string }> }>

export async function GET(req: Request, { params }: RouteContext) {
   if (!(await requirePermission(req, 'users', 'read'))) return forbidden()

   const { userId } = await params

   try {
      const user = await prisma.user.findUnique({
         where: { id: userId },
         select: userSelect,
      })

      if (!user) return getErrorResponse(404, 'USER NOT FOUND')

      return NextResponse.json(user)
   } catch (error) {
      console.error('[ADMIN_USER_GET]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

export async function PATCH(req: Request, { params }: RouteContext) {
   const actor = await requirePermission(req, 'users', 'write')
   if (!actor) return forbidden()

   const { userId } = await params

   try {
      const data = userPatch.parse(await req.json())

      const existing = await prisma.user.findUnique({
         where: { id: userId },
         select: { id: true },
      })

      if (!existing) return getErrorResponse(404, 'USER NOT FOUND')

      /* Banning an owner is the same lock-out as demoting them, so it passes
         through the same rules. A rename or a new phone number does not. */
      if (data.isBanned === true) {
         const refusal = await checkOwnerLockout(userId, 'ban', actor.id)
         if (refusal) return refusal
      }

      const before = await prisma.user.findUnique({
         where: { id: userId },
         select: { name: true, email: true, phone: true, isBanned: true },
      })
      /* The same row the lockout check read; if it has vanished between the two
         reads there is nothing to diff against and nothing to update. */
      if (!before) return getErrorResponse(404, 'USER NOT FOUND')

      const user = await prisma.$transaction(async (tx) => {
         const updated = await tx.user.update({
            where: { id: userId },
            data,
            select: userSelect,
         })

         /* Ban and unban have their own actions because an investigation asks
            «who locked this account?» as its own question; a rename is an
            update. */
         const banning = data.isBanned === true && before?.isBanned !== true
         const unbanning = data.isBanned === false && before?.isBanned === true
         /* One of three actions; kept as explicit branches so the reader does
            not have to hold two ternaries in their head. */
         let action: 'USER_BAN' | 'USER_UNBAN' | 'USER_UPDATE' = 'USER_UPDATE'
         if (banning) action = 'USER_BAN'
         else if (unbanning) action = 'USER_UNBAN'

         await recordAudit(tx, {
            actorId: actor.id,
            actorRole: 'admin',
            action,
            entityType: 'User',
            entityId: userId,
            changes: {
               name: { from: before.name, to: updated.name },
               email: { from: before.email, to: updated.email },
               phone: { from: before.phone, to: updated.phone },
               isBanned: { from: before.isBanned, to: updated.isBanned },
            },
         })

         return updated
      })

      if (data.isBanned === true || data.email !== undefined || data.phone !== undefined) {
         await revokeSubjectSessions('user', userId)
      }

      return NextResponse.json(user)
   } catch (error) {
      if (error instanceof ZodError) {
         return getErrorResponse(400, 'INVALID USER', error)
      }

      /* A duplicate email or phone is the caller's problem, not a server fault. */
      if (
         error !== null &&
         typeof error === 'object' &&
         'code' in error &&
         error.code === 'P2002'
      ) {
         return getErrorResponse(409, 'EMAIL OR PHONE ALREADY IN USE')
      }

      console.error('[ADMIN_USER_PATCH]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

/**
 * The lock-out gate for a ban or a delete.
 *
 * Returns the refusal response, or `null` to proceed. Shared by the two routes
 * that can take an owner out of the panel, so they cannot disagree about
 * whether the primary owner is removable.
 */
async function checkOwnerLockout(
   userId: string,
   change: AccessChange,
   actorId: string
): Promise<Response | null> {
   const [target, roleLinks, installation, otherOwners] = await Promise.all([
      prisma.user.findUnique({
         where: { id: userId },
         select: { id: true },
      }),
      /* Read through `UserRole` rather than as a nested relation: the gate has
         already answered a `user.findUnique` with `roles` in its select, and a
         second relation read is indistinguishable from that one in a test
         double. The link table is unambiguous. */
      prisma.userRole.findMany({
         where: { userId },
         select: { roleId: true },
      }),
      prisma.installationState.findUnique({
         where: { id: 'default' },
         select: { primaryOwnerId: true },
      }),
      prisma.userRole.count({
         where: {
            roleId: 'owner',
            userId: { not: userId },
         },
      }),
   ])

   if (!target) return getErrorResponse(404, 'USER NOT FOUND')

   /* A customer holds no roles, so none of these rules can apply: there is no
      owner to protect, and «you cannot ban yourself» is about staff whose own
      session is the one being taken away. Customers are banned and deleted by
      this route every day. */
   if (roleLinks.length === 0) return null

   const refusal = accessRefusal(
      {
         userId,
         roleIds: roleLinks.map((entry) => entry.roleId),
         primaryOwnerId: installation?.primaryOwnerId ?? null,
         otherOwnersAfter: otherOwners,
      },
      change,
      actorId
   )

   switch (refusal) {
      case 'PRIMARY_OWNER_IMMUTABLE': {
         return getErrorResponse(403, 'PRIMARY_OWNER_IMMUTABLE')
      }
      case 'LAST_OWNER': {
         return getErrorResponse(409, 'LAST_OWNER')
      }
      case 'SELF_ACCESS_CHANGE': {
         return getErrorResponse(403, 'SELF_ACCESS_CHANGE')
      }
      default: {
         return null
      }
   }
}

export async function DELETE(req: Request, { params }: RouteContext) {
   const actor = await requirePermission(req, 'users', 'write')
   if (!actor) return forbidden()

   const { userId } = await params

   try {
      const existing = await prisma.user.findUnique({
         where: { id: userId },
         select: { id: true },
      })

      if (!existing) return getErrorResponse(404, 'USER NOT FOUND')

      /* Deleting the account that owns the shop, or the last one that can reach
         settings, is the same lock-out a bad role change would cause. */
      const refusal = await checkOwnerLockout(userId, 'delete', actor.id)
      if (refusal) return refusal

      /* Orders are financial history: a customer with orders is banned, never
         erased. The panel uses `isBanned` for exactly this case. */
      const orders = await prisma.order.count({ where: { userId } })

      if (orders > 0) {
         return getErrorResponse(409, 'USER HAS ORDERS — BAN INSTEAD')
      }

      const user = await prisma.$transaction(async (tx) => {
         const removed = await tx.user.delete({
            where: { id: userId },
            select: { id: true, email: true, phone: true },
         })

         /* The trail outlives the row it describes, which is why `AuditLog` has
            no foreign key to `User`: deleting an account must not erase what an
            administrator did. */
         await recordAudit(tx, {
            actorId: actor.id,
            actorRole: 'admin',
            action: 'USER_DELETE',
            entityType: 'User',
            entityId: userId,
            metadata: { email: removed.email, phone: removed.phone },
         })

         return removed
      })

      await revokeSubjectSessions('user', userId)

      return NextResponse.json(user)
   } catch (error) {
      console.error('[ADMIN_USER_DELETE]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

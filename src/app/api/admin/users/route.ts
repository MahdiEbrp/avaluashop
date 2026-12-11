import { recordAudit } from '@/lib/audit'
import {
   ADMIN_WRITE_POLICY,
   clientIp,
   consumeAll,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'
import { forbidden, requirePermission } from '@/lib/require-permission'
import prisma from '@/lib/prisma'
import { getErrorResponse } from '@/lib/utils'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

import { contactSchema } from '@/lib/admin/user-contact'

/**
 * Create a customer, from the admin panel.
 *
 * Deliberately narrow: it creates a *customer* and nothing else. An
 * administrator is not created here — they are invited, with a one-time link,
 * by the route at `owners/new`. Keeping the two apart is the point of D4/the
 * checklist's «دعوت، نه تعیین رمز»: there is no code path in this panel that
 * accepts a password an operator typed for someone else.
 *
 * No password either. The account is created unverified, with `isCustomer:
 * true` and no `UserRole`, and the customer signs in the way customers already
 * do: an OTP to their phone. That is why this route never touches
 * `passwordHash` — a customer row with one would be a second, unaudited way in.
 */
const createUserSchema = contactSchema.and(
   z.object({
      name: z.string().trim().min(1).max(120),
      /* The wizard's second step collects an address; it is optional because an
         operator adding a walk-in customer often does not have one yet. */
      address: z
         .object({
            address: z.string().trim().min(1).max(500),
            city: z.string().trim().min(1).max(120),
            postalCode: z.string().trim().max(20).optional(),
         })
         .optional(),
      /* The third step's consent, recorded on the row rather than assumed. */
      subscribeEmail: z.boolean().default(false),
      subscribePhone: z.boolean().default(false),
   })
)

const createdSelect = {
   id: true,
   name: true,
   email: true,
   phone: true,
   isCustomer: true,
   createdAt: true,
} as const

/**
 * Which of the two contact values is already in the table, if any.
 *
 * Checked before the insert so the common case — an address already known —
 * answers 409 with a code a form can act on, rather than a P2002 the client has
 * to parse. The order matters only for the message: email first, because
 * operators add a phone-only customer far more often than the reverse.
 */
async function findTakenContact(email: string | null, phone: string | undefined) {
   if (email) {
      const existing = await prisma.user.findUnique({
         where: { email },
         select: { id: true },
      })
      if (existing) return 'EMAIL_TAKEN'
   }
   if (phone) {
      const existing = await prisma.user.findUnique({
         where: { phone },
         select: { id: true },
      })
      if (existing) return 'PHONE_TAKEN'
   }
   return null
}

export async function POST(req: Request) {
   const actor = await requirePermission(req, 'users', 'write')
   if (!actor) return forbidden()

   const limit = await consumeAll([
      {
         key: limitKey('admin-users-create', clientIp(req), actor.id),
         policy: ADMIN_WRITE_POLICY,
      },
   ])
   if (!limit.allowed) return tooManyRequests(limit.retryAfterSeconds)

   try {
      /* `contactSchema` normalises on the way in: Persian digits become Latin
         and `+98…` becomes `09…`, so the row holds one spelling of a number no
         matter which client created it. The form does the same, and neither
         copy is trusted to be the only one. */
      const input = createUserSchema.parse(await req.json())
      const email = input.email?.toLowerCase() ?? null

      const taken = await findTakenContact(email, input.phone)
      if (taken) return getErrorResponse(409, taken)

      const created = await prisma.$transaction(async (tx) => {
         const user = await tx.user.create({
            data: {
               name: input.name,
               email,
               phone: input.phone ?? null,
               isCustomer: true,
               /* Created by an operator, not by the person: nothing about the
                  contact details has been proven yet. */
               isEmailVerified: false,
               isPhoneVerified: false,
               isEmailSubscribed: input.subscribeEmail,
               isPhoneSubscribed: input.subscribePhone,
            },
            select: createdSelect,
         })

         if (input.address) {
            await tx.address.create({
               data: {
                  userId: user.id,
                  address: input.address.address,
                  city: input.address.city,
                  postalCode: input.address.postalCode ?? '',
                  /* "Same as the account" is the normal case for a customer an
                     operator adds on their behalf. */
                  phone: input.phone ?? '',
               },
            })
         }

         /* In the same transaction as the row it describes: an audit entry for
            a user that was rolled back would be worse than none. */
         await recordAudit(tx, {
            actorId: actor.id,
            actorRole: 'admin',
            action: 'USER_CREATE',
            entityType: 'User',
            entityId: user.id,
            metadata: { isCustomer: true, hasAddress: Boolean(input.address) },
         })

         return user
      })

      return NextResponse.json(created, { status: 201 })
   } catch (error) {
      if (error instanceof ZodError) {
         return getErrorResponse(400, 'INVALID_USER', error)
      }
      if (error instanceof SyntaxError) {
         return getErrorResponse(400, 'INVALID_USER')
      }
      if (
         error &&
         typeof error === 'object' &&
         'code' in error &&
         error.code === 'P2002'
      ) {
         /* The pre-checks cover the quiet path; this covers the race between
            two operators creating the same customer at once. */
         return getErrorResponse(409, 'USER ALREADY EXISTS')
      }
      console.error('[ADMIN_USER_CREATE]', error)
      return getErrorResponse(500, 'Internal error')
   }
}

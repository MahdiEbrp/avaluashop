import prisma from '@/lib/prisma'
import { type Level, type Section, hasPermission } from '@/lib/permissions'
import { getErrorResponse } from '@/lib/utils'

/**
 * The permission gate for admin routes.
 *
 * It replaces `adminId(req)` at every call site that touches a section, and it
 * is deliberately *not* a pure header check: the JWT carries `sub` and
 * `role: 'admin' | 'user'` only, never the organisation roles. That is on
 * purpose — a role baked into a token is a role that keeps working for the rest
 * of the token's lifetime after someone is demoted. The cost is one indexed read
 * per guarded request: `UserRole` is keyed on `userId`, so it is a single
 * primary-key lookup, not a join over the table.
 *
 * `proxy.ts` cannot do this. It runs on the edge for every request and must not
 * read the database, so it stays what it is: proof that the caller holds a live
 * admin token. Whether that administrator may touch *this* section is decided
 * here.
 *
 * ## Why it fails closed
 *
 * Every `null` below returns 403. An unknown role id, a user with no roles, a
 * database that does not answer — none of them is "probably fine". There are
 * forty admin routes; the one that forgets to call this is the bug the test
 * suite catches, but the one that calls it during a database blip must not open
 * the door.
 */

export interface AdminActor {
   /** `User.id` of the signed-in administrator. */
   id: string
   /** Role ids held, as stored in `UserRole`. */
   roles: string[]
}

/**
 * Read the caller's identity and roles.
 *
 * Returns `null` when the request is not an authenticated admin request, when
 * the subject has vanished, or when the lookup throws. A caller cannot
 * distinguish those cases from the outside, and should not.
 */
export async function adminActor(req: Request): Promise<AdminActor | null> {
   /* The proxy stamps these from the verified token and strips them from every
      public path, so a client cannot inject them. This is the same trust
      boundary `adminId` already relied on. */
   if (req.headers.get('X-USER-ROLE') !== 'admin') return null

   const id = req.headers.get('X-USER-ID')
   if (!id) return null

   try {
      const user = await prisma.user.findUnique({
         where: { id },
         select: {
            id: true,
            isActive: true,
            roles: { select: { roleId: true } },
         },
      })

      /* A deactivated account keeps its rows but loses its access immediately,
         without waiting for the token to expire. */
      if (!user?.isActive) return null

      return { id: user.id, roles: user.roles.map((entry) => entry.roleId) }
   } catch {
      /* A database that cannot answer is a closed door, not an open one. */
      return null
   }
}

/**
 * 403 with a machine-readable body.
 *
 * The UI translates these; the routes never send prose. Same convention as the
 * refund and install endpoints.
 */
export function forbidden(): Response {
   return getErrorResponse(403, 'FORBIDDEN')
}

/**
 * The gate itself.
 *
 * ```ts
 * const actor = await requirePermission(req, 'products', 'write')
 * if (!actor) return forbidden()
 * ```
 *
 * Returning the actor rather than a boolean keeps the common case one call: the
 * route almost always needs the id afterwards, for the audit row or for an
 * ownership check.
 */
export async function requirePermission(
   req: Request,
   section: Section,
   level: Level
): Promise<AdminActor | null> {
   const actor = await adminActor(req)
   if (!actor) return null

   return hasPermission(actor.roles, section, level) ? actor : null
}

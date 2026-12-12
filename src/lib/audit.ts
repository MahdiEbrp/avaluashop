import type { Prisma } from '@/generated/prisma/client'

type Tx = Prisma.TransactionClient

/**
 * The audit trail: one row per administrative change, written in the same
 * transaction as the change it records.
 *
 * Why it lives in the caller's transaction rather than running after the
 * response: a record that can fail independently is a record that can go
 * missing, and a trail with silent holes is worse than no trail because it
 * looks complete. `recordAudit` therefore takes a transaction client and never
 * a top-level client — that signature is the guarantee. If the insert fails,
 * the change rolls back with it.
 *
 * What is deliberately absent: no foreign key to `User` (deleting an account
 * must not erase what an administrator did) and no update/delete path (the SQL
 * trigger refuses both, so history cannot be rewritten through the ORM).
 */

/** The admin operations the trail covers. */
export type AuditAction =
   | 'PRODUCT_CREATE'
   | 'PRODUCT_UPDATE'
   | 'PRODUCT_DELETE'
   | 'PRODUCT_ARCHIVE'
   /* Availability changed for many products at once from the table's selection
      bar. Separate from `PRODUCT_UPDATE` because the diff is one boolean, not a
      field edit, and an investigation asks «who pulled the catalogue offline?»
      as its own question. */
   | 'PRODUCT_PUBLISH'
   | 'PRODUCT_UNPUBLISH'
   | 'ORDER_UPDATE'
   | 'ORDER_STATUS_CHANGE'
   | 'REFUND_COMPLETE'
   | 'REFUND_DENY'
   /* User administration. These arrived with the rebuilt users page, which is
      the first part of the panel that can change who can sign in. A create and
      an invitation are separate actions because they produce different things:
      a row with no way in, and a row with a live 30-minute link. */
   | 'USER_CREATE'
   | 'USER_INVITE'
   | 'USER_UPDATE'
   | 'USER_BAN'
   | 'USER_UNBAN'
   | 'USER_ANONYMIZE'
   | 'USER_DELETE'
   | 'SESSIONS_REVOKE'
   | 'ROLE_CHANGE'
   /* A secret was set, rotated, deactivated, or deleted from the key manager.
      The value itself never reaches the trail: `redactSecrets` replaces it,
      and the screen only ever writes the key's name. */
   | 'SECRET_SET'
   | 'SECRET_DELETE'

/** The entity an action applies to. */
export type AuditEntityType = 'Product' | 'Order' | 'Refund' | 'User' | 'AppSecret'

/**
 * Field names that must never reach the trail, lowercased for comparison.
 *
 * This is a deny-list rather than an allow-list because the trail records a
 * diff of whatever the caller changed, and enumerating every safe field would
 * silently drop new ones. The names here are the ones that carry credentials;
 * anything matching an entry — at any depth — is replaced by a placeholder, so
 * a reader can see that a field changed without seeing its value.
 */
const SECRET_FIELD_PATTERN =
   /pass(word)?|hash|token|secret|salt|otp|api[-_]?key|private[-_]?key|credential/i

const REDACTED = '[redacted]'

/**
 * Deep-copy `value`, replacing every secret-looking field's value.
 *
 * Arrays and nested objects are walked because an entity diff can legitimately
 * be nested (`{ user: { email, passwordResetHash } }`). Dates and Prisma
 * `Decimal` values are returned as-is; the caller serialises for JSON.
 */
export function redactSecrets(value: unknown): unknown {
   if (Array.isArray(value)) return value.map((item) => redactSecrets(item))
   if (value === null || typeof value !== 'object') return value
   if (value instanceof Date) return value

   const source = value as Record<string, unknown>
   const result: Record<string, unknown> = {}
   for (const [key, entry] of Object.entries(source)) {
      result[key] = SECRET_FIELD_PATTERN.test(key) ? REDACTED : redactSecrets(entry)
   }
   return result
}

/**
 * The previous and next value of every field that actually differs.
 *
 * Sending the full row would make the trail enormous and would bury the one
 * field that changed; sending nothing would make it useless. Only top-level
 * keys present in either snapshot are compared, and a key missing from one side
 * is recorded as `null` so "this field did not exist" is distinguishable from
 * "it existed and was empty".
 *
 * @returns `null` when nothing changed — the caller can then skip the write.
 */
export function diffFields(
   before: Record<string, unknown> | null | undefined,
   after: Record<string, unknown> | null | undefined
): Record<string, { from: unknown; to: unknown }> | null {
   const beforeRow = before ?? {}
   const afterRow = after ?? {}
   const keys = new Set([...Object.keys(beforeRow), ...Object.keys(afterRow)])

   const diff: Record<string, { from: unknown; to: unknown }> = {}
   for (const key of keys) {
      const from = beforeRow[key] ?? null
      const to = afterRow[key] ?? null
      /* Arrays and objects are compared by value so an equal array is not
         reported as a change merely because it is a new reference. */
      if (JSON.stringify(from) === JSON.stringify(to)) continue
      diff[key] = { from, to }
   }

   return Object.keys(diff).length > 0 ? diff : null
}

export interface AuditEntry {
   /** The admin's user id, from the proxy-verified `X-USER-ID` header. */
   actorId: string
   actorRole: string
   action: AuditAction
   entityType: AuditEntityType
   entityId: string
   /** Field-level diff, or `null` when the action has no diff (a create or a
    *  delete records its snapshot under `metadata.before`/`metadata.after`). */
   changes?: Record<string, { from: unknown; to: unknown }> | null
   /** Extra context that is not part of the entity: a refund note, a reason. */
   metadata?: Record<string, unknown> | null
}

/**
 * Write one trail entry.
 *
 * Takes `tx` (a transaction client) by design — see the module note. The caller
 * is expected to already be inside `prisma.$transaction`, so a failure here
 * aborts the surrounding change.
 */
export async function recordAudit(tx: Tx, entry: AuditEntry): Promise<void> {
   await tx.auditLog.create({
      data: {
         actorId: entry.actorId,
         actorRole: entry.actorRole,
         action: entry.action,
         entityType: entry.entityType,
         entityId: entry.entityId,
         /* `undefined` makes Prisma omit the column and the database store
            SQL NULL, which is what "this action carried no diff" means. The
            keys stay in the object so the intent is visible. */
         changes: entry.changes
            ? (redactSecrets(entry.changes) as Prisma.InputJsonValue)
            : undefined,
         metadata: entry.metadata
            ? (redactSecrets(entry.metadata) as Prisma.InputJsonValue)
            : undefined,
      },
   })
}

/**
 * Read the trail for one entity, newest first.
 *
 * Not used by the write paths; it exists so an investigation (and its test) has
 * one obvious query instead of ad-hoc Prisma calls with different orderings.
 */
export function auditTrailFor(entityType: AuditEntityType, entityId: string) {
   return {
      where: { entityType, entityId },
      orderBy: { createdAt: 'desc' as const },
      take: 100,
   }
}

/**
 * The scalar `Product` columns the admin product routes can change.
 *
 * Kept as one list so `GET`-after-`PATCH` and `PATCH`'s diff agree on what "the
 * product" means; a column added to one and not the other would show up as a
 * phantom change in the trail. Relations are deliberately absent — see the
 * `metadata.relationsTouched` note in the PATCH route.
 */
const AUDITABLE_PRODUCT_FIELDS = [
   /* `id` is deliberately absent — it identifies the entity, it is not a
      property that can change, and including it produced a phantom diff
      whenever one side of the comparison was a partial select. */
   'title',
   'description',
   'price',
   'discount',
   'stock',
   'status',
   'isAvailable',
   'isFeatured',
   'isFastDelivery',
   'isPhysical',
   'brandId',
] as const

/**
 * Project a product row onto the auditable columns.
 *
 * Why project instead of diffing the whole row: `updatedAt` always differs and
 * would make every save look like a change, and the included relations would
 * bury the one column that moved.
 */
export function scanAuditableFields(
   row: Record<string, unknown>
): Record<string, unknown> {
   const picked: Record<string, unknown> = {}
   for (const field of AUDITABLE_PRODUCT_FIELDS) picked[field] = row[field] ?? null
   return picked
}

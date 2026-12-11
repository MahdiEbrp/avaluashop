/**
 * Who may do what in the admin panel.
 *
 * The matrix lives in code, not in the database, and that is a security
 * decision rather than a convenience one. `Role` exists as a table so a
 * deployment can add a role without a schema change, but it holds only a label,
 * a `rank` and an `isSystem` flag. If permissions themselves were rows, an
 * `UPDATE` — or a SQL injection with write access to `Role` — would silently
 * widen access, and the audit trail would record it afterwards. A key that is
 * not in this file is not a permission, wherever it came from.
 *
 * Sections mirror the top-level directories under `src/app/api/admin/`, which is
 * the unit the routes are actually grouped by. `attribute-groups` is separate
 * from `attributes` because the picker that manages them is a separate screen;
 * they are granted together today but the split costs nothing and stops a
 * future role from having to be reorganised.
 */

/** Every part of the panel that can be granted or withheld. */
export const SECTIONS = [
   'orders',
   'payments',
   'codes',
   'products',
   'categories',
   'brands',
   'attributes',
   'attribute-groups',
   'banners',
   'users',
   'shipping-methods',
   'tax-rates',
   'payment-providers',
   'settings',
] as const

export type Section = (typeof SECTIONS)[number]

/** Read implies the UI; write implies read. There is no "write only". */
export type Level = 'read' | 'write'

/**
 * Role id → section → highest level granted.
 *
 * A section that is absent is *not granted*, so every entry here is exhaustive
 * on purpose: adding a section to `SECTIONS` without deciding who may see it
 * leaves it dark for everyone except `owner`, and `permissions.test.ts` fails
 * until it is written down. Deny-by-default is the only safe direction for a
 * table that is read as an allow-list.
 */
export const ROLE_MATRIX: Readonly<
   Record<string, Readonly<Partial<Record<Section, Level>>>>
> = {
   /* The primary administrator. Everything, including settings. */
   owner: grantAll('write'),

   /* A general administrator: everything an owner has except the ability to
      change deployment-wide settings (mail transport, payment providers),
      which is where a mistake is hardest to notice and hardest to undo. */
   admin: adminGrants(),

   /* Sales staff touch orders, refunds and discount codes and nothing else. */
   sales: {
      orders: 'write',
      payments: 'write',
      codes: 'write',
   },

   /* Catalogue staff own the product tree. They cannot see an order, because a
      product manager has no business reading customer addresses. */
   catalog: {
      products: 'write',
      categories: 'write',
      brands: 'write',
      attributes: 'write',
      'attribute-groups': 'write',
   },

   /* Support reads orders and users to answer a question. Deliberately read:
      a support agent who can edit a user can change the address of someone
      else's order, and that is a fraud vector, not a convenience. */
   support: {
      orders: 'read',
      users: 'read',
   },
}

/**
 * Everything except `settings`.
 *
 * Written as a filter rather than `{ ...grantAll('write'), settings: undefined }`
 * because the latter leaves a key whose value is `undefined` — truthy on
 * `Object.keys`, falsy in the lookup, and the kind of shape that makes a
 * completeness test lie. `permissions.test.ts` asserts no entry ever holds a
 * value that is not `'read'` or `'write'`, and it caught exactly that.
 */
function adminGrants(): Record<Section, Level> {
   const grants = grantAll('write')
   delete (grants as Partial<Record<Section, Level>>).settings
   return grants
}

/** Every section at one level. */
function grantAll(level: Level): Record<Section, Level> {
   return Object.fromEntries(SECTIONS.map((section) => [section, level])) as Record<
      Section,
      Level
   >
}

/**
 * Role ids the code depends on.
 *
 * `Role` rows are seeded by the merge migration, and the seed and this list
 * must not drift: a role named here but absent from the table would be granted
 * by code and invisible in the panel, and the reverse would show a role that
 * grants nothing. `permissions.test.ts` compares the two.
 */
export const SYSTEM_ROLE_IDS = Object.keys(ROLE_MATRIX)

/**
 * Whether `level` is at least `required`.
 *
 * Write satisfies read, never the other way round.
 */
export function satisfies(level: Level, required: Level): boolean {
   return level === 'write' || required === 'read'
}

/**
 * The effective level a set of roles grants on a section, or `null` for none.
 *
 * Multiple roles combine by taking the strongest grant — that is why a user
 * with `catalog` and `support` can read orders and write products. Unknown role
 * ids contribute nothing: an id that is not in `ROLE_MATRIX` cannot be a
 * permission, which is what keeps the database out of the decision.
 */
export function effectiveLevel(
   roleIds: readonly string[],
   section: Section
): Level | null {
   let best: Level | null = null

   for (const roleId of roleIds) {
      const granted = ROLE_MATRIX[roleId]?.[section]
      if (!granted) continue
      if (granted === 'write') return 'write'
      best = 'read'
   }

   return best
}

/**
 * The single question the routes ask.
 *
 * `hasPermission` is deliberately total: an empty role list, an unknown role, a
 * section that was never granted — every one of them answers `false`. A route
 * that forgets to check is a bug, but a check that defaults to `true` is a
 * breach, so the default here is the quiet one.
 */
export function hasPermission(
   roleIds: readonly string[],
   section: Section,
   required: Level
): boolean {
   const level = effectiveLevel(roleIds, section)
   return level !== null && satisfies(level, required)
}

/**
 * Sections a set of roles can see at all — drives the sidebar.
 *
 * Order follows `SECTIONS` so the menu is stable rather than depending on the
 * order roles happen to be listed in.
 */
export function visibleSections(roleIds: readonly string[]): Section[] {
   return SECTIONS.filter((section) => effectiveLevel(roleIds, section) !== null)
}

/**
 * The highest `rank` among a set of roles, or `0` for none.
 *
 * Used for the rule "a holder cannot assign a role at or above its own": rank
 * is a property of the role, and taking the maximum means holding a small role
 * alongside a large one grants the larger one's reach rather than the smaller.
 */
export const ROLE_RANK: Readonly<Record<string, number>> = {
   owner: 100,
   admin: 80,
   sales: 60,
   catalog: 60,
   support: 40,
}

/**
 * The five boot roles as rows, for the two places that must materialise them:
 * the destructive `Owner`→`User` migration, and the install wizard on a
 * database where nothing has been migrated (because nothing was there yet).
 *
 * Derived from `ROLE_RANK` rather than restated, so a rank can never disagree
 * between the matrix that grants the access and the row the panel lists.
 */
export const BOOT_ROLES: readonly {
   id: string
   labelKey: string
   rank: number
}[] = Object.entries(ROLE_RANK).map(([id, rank]) => ({
   id,
   labelKey: `adminUsers.role_${id}`,
   rank,
}))

/**
 * Owner only, for the sections the matrix withholds from everyone else.
 *
 * `settings` is the one section `adminGrants()` deliberately omits: mail
 * transport and payment credentials are where a quiet mistake costs the most.
 * Reading it as a plain `write` check would hand it to every general
 * administrator, so the question is asked the way the matrix states it — does
 * this set of roles reach `settings` at all?
 */
export function isPrimaryAdministrator(roleIds: readonly string[]): boolean {
   return effectiveLevel(roleIds, 'settings') === 'write'
}

export function highestRank(roleIds: readonly string[]): number {
   let best = 0
   for (const roleId of roleIds) best = Math.max(best, ROLE_RANK[roleId] ?? 0)
   return best
}

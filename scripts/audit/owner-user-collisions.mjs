#!/usr/bin/env node
/**
 * Read-only audit: can `Owner` be merged into `User` without a collision?
 *
 * `User.email` and `User.phone` are both `@unique`, but nothing keeps an
 * `Owner` from carrying the same address as a `User` — the two tables have
 * never been compared. That matters because the merge
 * (`2027-01-05-merge-owner-into-user.sql`) is an `INSERT ... SELECT`: a single
 * shared address turns into a `unique_violation` **in the middle** of the
 * migration, after some rows have moved and before `DROP TABLE` ever runs.
 *
 * This script answers the question *before* anything changes, on a copy of the
 * production database. It reads; it never writes.
 *
 * Exit codes:
 *   0  no collision — the merge can proceed
 *   1  collision found — merge is blocked until a human decides per row
 *   2  the script could not run (missing DATABASE_URL, no such table, ...)
 *
 * Usage:
 *   DATABASE_URL=postgres://... node scripts/audit/owner-user-collisions.mjs
 *   DATABASE_URL=... node scripts/audit/owner-user-collisions.mjs --json
 */
import { Client } from 'pg'

/**
 * The only shape this audit needs from a database handle.
 *
 * Declared structurally rather than as `pg.Client` so the tests can pass a
 * PGlite instance — real PostgreSQL, in-process, no server to start. Both
 * satisfy this, and nothing here depends on the driver.
 *
 * @typedef {{ query: (text: string) => Promise<{ rows: any[] }> }} Queryable
 */

/**
 * Collisions that would abort the merge. `lower()` on email mirrors the
 * case-insensitive lookups the login routes already use — `Owner` and `User`
 * can differ by case today and still be the same human.
 *
 * Phones are compared exactly: both columns are already normalised by
 * `normalizeIranianMobile` at the write sites, so a case-insensitive compare
 * would only create false positives.
 */
export const COLLISION_QUERIES = {
   email: `
      SELECT o.id AS owner_id, u.id AS user_id, o.email AS value
      FROM "Owner" o
      JOIN "User" u ON lower(o.email) = lower(u.email)
      ORDER BY o.email`,
   phone: `
      SELECT o.id AS owner_id, u.id AS user_id, o.phone AS value
      FROM "Owner" o
      JOIN "User" u ON o.phone = u.phone
      WHERE o.phone IS NOT NULL
      ORDER BY o.phone`,
}

/**
 * Whether the merge can run at all: the two tables must exist. A missing
 * `Owner` means the merge already happened (or this is a fresh database), and
 * a missing `User` means the schema was never applied — both are "cannot
 * answer", not "no collision".
 */
export const TABLES_EXIST = `
   SELECT to_regclass('public."Owner"') IS NOT NULL AS has_owner,
          to_regclass('public."User"')  IS NOT NULL AS has_user`

/**
 * @param {Queryable} client
 * @returns {Promise<{ has_owner: boolean, has_user: boolean }>}
 */
export async function tablePresence(client) {
   const { rows } = await client.query(TABLES_EXIST)
   return rows[0]
}

/**
 * @param {Queryable} client
 * @returns {Promise<{ email: object[], phone: object[] }>}
 */
export async function findCollisions(client) {
   const email = (await client.query(COLLISION_QUERIES.email)).rows
   const phone = (await client.query(COLLISION_QUERIES.phone)).rows
   return { email, phone }
}

/** Human-readable report. Deliberately not JSON — an operator reads this. */
export function formatReport({ email, phone }) {
   const lines = []
   for (const row of email) {
      lines.push(`  EMAIL  owner ${row.owner_id} == user ${row.user_id}  (${row.value})`)
   }
   for (const row of phone) {
      lines.push(`  PHONE  owner ${row.owner_id} == user ${row.user_id}  (${row.value})`)
   }
   return lines.join('\n')
}

async function main() {
   const url = process.env.DATABASE_URL
   if (!url) {
      console.error('DATABASE_URL is not set; this audit needs a database to read.')
      process.exit(2)
   }

   const ssl = /sslmode=/i.test(url) ? undefined : { rejectUnauthorized: false }
   const client = new Client({ connectionString: url, ssl })
   await client.connect()

   try {
      const presence = await tablePresence(client)

      if (!presence.has_owner) {
         console.error('No "Owner" table: the merge already ran, or this is a fresh database.')
         process.exit(2)
      }
      if (!presence.has_user) {
         console.error('No "User" table: the schema has not been applied here.')
         process.exit(2)
      }

      const collisions = await findCollisions(client)
      const total = collisions.email.length + collisions.phone.length

      if (process.argv.includes('--json')) {
         console.log(JSON.stringify({ total, ...collisions }, null, 2))
      } else if (total === 0) {
         console.log('No collisions. The merge can proceed.')
      } else {
         console.log(`${total} collision(s) — the merge would abort mid-transaction:`)
         console.log(formatReport(collisions))
      }

      process.exit(total === 0 ? 0 : 1)
   } finally {
      await client.end()
   }
}

/* Only run when invoked directly; the tests import the exports above. */
if (import.meta.url === `file://${process.argv[1]}`) {
   await main()
}

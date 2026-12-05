import { readFile } from 'node:fs/promises'

import { PGlite } from '@electric-sql/pglite'

import { SQL_DIR } from '../../../scripts/list-sql.mjs'
import { splitStatements } from '../../../scripts/split-sql.mjs'

/**
 * Executes `prisma/sql/2026-12-05-order-idempotency-uniqueness.sql` against real
 * PostgreSQL.
 *
 * The route's concurrency handling is built on this index existing: it catches
 * P2002 to reconcile two requests that both passed the initial lookup, and it
 * serves a retry from the committed order. Every test of that logic runs against
 * a mock, so none of them can prove the index exists in a real database — and
 * the repository has no Prisma Migrate baseline, so `schema.prisma` is not
 * evidence either.
 *
 * The interesting cases are the two that would take a deploy down: duplicates
 * already in the table (the index cannot be created) and a second application
 * (the index must not be recreated).
 */
// eslint-disable-next-line security/detect-non-literal-fs-filename -- repo-relative path built from `SQL_DIR`
const readRepoFile = (path: string) => readFile(path, 'utf8')

const MIGRATION = `${SQL_DIR}/2026-12-05-order-idempotency-uniqueness.sql`

/** The columns the migration touches, with the key nullable as Prisma declares. */
const BASE_TABLES = `
CREATE TABLE "Order" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "idempotencyKey" TEXT,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
  "total" INTEGER NOT NULL DEFAULT 0
);
`

const apply = async (db: PGlite) => {
   const sql = await readRepoFile(MIGRATION)
   for (const statement of splitStatements(sql)) await db.query(statement)
}

const insert = async (
   db: PGlite,
   rows: readonly { id: string; userId: string; key: string | null; at?: string }[]
) => {
   /* Sequential on purpose: two rows written by one `Promise.all` can land in
      the same millisecond, and the repair test needs a real order to assert on.
      Callers that want "these two must collide" pass a duplicate key, not a
      timing accident. */
   for (const row of rows) {
      const key = row.key === null ? 'NULL' : `'${row.key}'`
      const at = row.at ?? 'now()'
      await db.exec(
         `INSERT INTO "Order" ("id","userId","idempotencyKey","createdAt") VALUES ('${row.id}','${row.userId}',${key},${at})`
      )
   }
}

const keyOf = async (db: PGlite, id: string) => {
   const { rows } = await db.query<{ key: string | null }>(
      `SELECT "idempotencyKey" AS key FROM "Order" WHERE "id" = $1`,
      [id]
   )
   return rows[0].key
}

describe('order idempotency uniqueness migration', () => {
   let db: PGlite

   beforeEach(async () => {
      db = new PGlite()
      await db.exec(BASE_TABLES)
   })

   afterEach(async () => {
      await db.close()
   })

   it('allows two orders with one key before the migration, which is the bug', async () => {
      /* The starting state, pinned so that a future edit of the fixture cannot
         quietly stop proving anything. Without the index nothing stops a second
         checkout: both reserve inventory and the customer pays twice. */
      await insert(db, [
         { id: 'o1', userId: 'u1', key: 'checkout-abcdef1234567890' },
      ])
      await insert(db, [
         { id: 'o2', userId: 'u1', key: 'checkout-abcdef1234567890' },
      ])

      const { rows } = await db.query<{ count: number }>(
         `SELECT count(*)::int AS count FROM "Order"`
      )
      expect(rows[0].count).toBe(2)
   })

   it('rejects a duplicate key once the index exists', async () => {
      await apply(db)
      await insert(db, [
         { id: 'o1', userId: 'u1', key: 'checkout-abcdef1234567890' },
      ])

      await expect(
         insert(db, [
            { id: 'o2', userId: 'u1', key: 'checkout-abcdef1234567890' },
         ])
      ).rejects.toThrow(/duplicate key value violates unique constraint/)
   })

   it('scopes the key to one user, so two shoppers may send the same string', async () => {
      /* The key is client-generated; two different clients can pick the same
         one and must not collide with each other. */
      await apply(db)

      await expect(
         insert(db, [
            { id: 'o1', userId: 'u1', key: 'checkout-abcdef1234567890' },
            { id: 'o2', userId: 'u2', key: 'checkout-abcdef1234567890' },
         ])
      ).resolves.toBeUndefined()
   })

   it('permits any number of orders without a key', async () => {
      /* `NULL` is the normal state for a checkout that sent none, and a unique
         index does not collide NULLs. */
      await apply(db)

      await expect(
         insert(db, [
            { id: 'o1', userId: 'u1', key: null },
            { id: 'o2', userId: 'u1', key: null },
         ])
      ).resolves.toBeUndefined()
   })

   it('repairs duplicates instead of failing the deploy', async () => {
      /* The case that would break a build: `CREATE UNIQUE INDEX` on a table
         that already holds duplicates throws, and `set -e` in the build script
         turns that into a failed deploy. The repair has to run first. */
      await insert(db, [
         { id: 'o1', userId: 'u1', key: 'checkout-abcdef1234567890', at: `'2026-01-01 10:00:00'` },
         { id: 'o2', userId: 'u1', key: 'checkout-abcdef1234567890', at: `'2026-01-01 10:00:05'` },
      ])

      await expect(apply(db)).resolves.toBeUndefined()

      await expect(
         insert(db, [
            { id: 'o3', userId: 'u1', key: 'checkout-abcdef1234567890' },
         ])
      ).rejects.toThrow(/duplicate key value/)
   })

   it('keeps the earliest order and clears the key on the later ones', async () => {
      /* Which row survives is a decision, not an accident: the earliest order is
         the one the client received first and the one inventory was reserved
         against. The later rows are kept — an order is not ours to delete
         because a key was reused — but they stop answering the lookup. */
      await insert(db, [
         { id: 'later', userId: 'u1', key: 'checkout-abcdef1234567890', at: `'2026-01-01 10:00:05'` },
         { id: 'earlier', userId: 'u1', key: 'checkout-abcdef1234567890', at: `'2026-01-01 10:00:00'` },
      ])

      await apply(db)

      await expect(keyOf(db, 'earlier')).resolves.toBe('checkout-abcdef1234567890')
      await expect(keyOf(db, 'later')).resolves.toBeNull()
   })

   it('breaks a createdAt tie by id, so the same row always survives', async () => {
      /* Two rows written in the same millisecond are otherwise ordered by
         whatever the planner returns, which makes the repair non-deterministic
         between environments. */
      const at = `'2026-01-01 10:00:00'`
      await insert(db, [
         { id: 'bbb', userId: 'u1', key: 'checkout-abcdef1234567890', at },
         { id: 'aaa', userId: 'u1', key: 'checkout-abcdef1234567890', at },
      ])

      await apply(db)

      await expect(keyOf(db, 'aaa')).resolves.toBe('checkout-abcdef1234567890')
      await expect(keyOf(db, 'bbb')).resolves.toBeNull()
   })

   it('leaves other users alone when repairing', async () => {
      await insert(db, [
         { id: 'u1-a', userId: 'u1', key: 'checkout-abcdef1234567890', at: `'2026-01-01 10:00:00'` },
         { id: 'u1-b', userId: 'u1', key: 'checkout-abcdef1234567890', at: `'2026-01-01 10:00:01'` },
         { id: 'u2-a', userId: 'u2', key: 'checkout-abcdef1234567890' },
      ])

      await apply(db)

      /* u2's row is the only one with that key for u2, so it is position 1 in
         its own partition and must keep its key. */
      await expect(keyOf(db, 'u2-a')).resolves.toBe('checkout-abcdef1234567890')
   })

   it('is idempotent: a second deploy changes nothing', async () => {
      await insert(db, [
         { id: 'o1', userId: 'u1', key: 'checkout-abcdef1234567890', at: `'2026-01-01 10:00:00'` },
      ])
      await apply(db)
      const before = await keyOf(db, 'o1')

      await apply(db)

      await expect(keyOf(db, 'o1')).resolves.toBe(before)
      const { rows } = await db.query<{ count: number }>(
         `SELECT count(*)::int AS count FROM pg_indexes WHERE indexname = 'Order_userId_idempotencyKey_key'`
      )
      expect(rows[0].count).toBe(1)
   })

   it('uses the name Prisma generates for the schema declaration', async () => {
      /* A different name would make a later `migrate diff` report drift and try
         to create a second index on the same columns. */
      await apply(db)

      const { rows } = await db.query<{ def: string }>(
         `SELECT indexdef AS def FROM pg_indexes WHERE indexname = 'Order_userId_idempotencyKey_key'`
      )
      expect(rows).toHaveLength(1)
      expect(rows[0].def).toContain('UNIQUE')
      expect(rows[0].def).toContain('"userId"')
      expect(rows[0].def).toContain('"idempotencyKey"')
   })

   it('is picked up by the deploy script, which reads the directory', async () => {
      const { listMigrations } = await import('../../../scripts/list-sql.mjs')

      await expect(listMigrations()).resolves.toContain(MIGRATION)
   })
})

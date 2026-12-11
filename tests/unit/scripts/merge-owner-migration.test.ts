import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { splitStatements } from '@/../scripts/split-sql.mjs'

/**
 * `prisma/manual/2027-01-05-merge-owner-into-user.sql` is the only file in this
 * repository that destroys a table, which is exactly why it does *not* live in
 * `prisma/sql/`: `scripts/vercel-build.sh` applies every file there on every
 * deploy, and a destructive migration must not run because someone pushed a
 * branch. Two things therefore have to be true
 * and are asserted against a real PostgreSQL rather than mocked:
 *
 *   1. running it twice is a no-op the second time, because the second build
 *      would otherwise fail on a table that is already gone;
 *   2. a collision aborts the whole thing with both tables untouched, because a
 *      half-moved database is worse than an unmigrated one.
 *
 * The fixture is the part of the schema this file touches, not the whole thing:
 * `User`, `Owner`, `Role`, `UserRole`, `InstallationState`.
 */

// eslint-disable-next-line security/detect-non-literal-fs-filename -- repo-relative path built from `import.meta.url`
const SQL = readFileSync(
   new URL('../../../prisma/manual/2027-01-05-merge-owner-into-user.sql', import.meta.url),
   'utf8'
)

/** A stand-in for a stored Argon2id digest. Not a credential. */
const STORED_HASH = 'argon2-hash'

const SCHEMA = `
   CREATE TABLE "User" (
      id text PRIMARY KEY,
      email text UNIQUE,
      phone text UNIQUE,
      name text,
      avatar text,
      "otpHash" text,
      "otpExpiresAt" timestamp(3),
      "otpAttempts" integer NOT NULL DEFAULT 0,
      "passwordHash" text,
      "passwordUpdatedAt" timestamp(3),
      "passwordResetHash" text UNIQUE,
      "passwordResetExpiresAt" timestamp(3),
      "isCustomer" boolean NOT NULL DEFAULT true,
      "isActive" boolean NOT NULL DEFAULT true,
      "isBanned" boolean NOT NULL DEFAULT false,
      "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   );
   CREATE TABLE "Owner" (
      id text PRIMARY KEY,
      email text UNIQUE NOT NULL,
      phone text UNIQUE,
      name text,
      avatar text,
      "otpHash" text,
      "otpExpiresAt" timestamp(3),
      "otpAttempts" integer NOT NULL DEFAULT 0,
      "passwordHash" text,
      "passwordUpdatedAt" timestamp(3),
      "passwordResetHash" text UNIQUE,
      "passwordResetExpiresAt" timestamp(3),
      "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   );
   CREATE TABLE "Role" (
      id text PRIMARY KEY,
      "labelKey" text NOT NULL,
      rank integer NOT NULL,
      "isSystem" boolean NOT NULL DEFAULT false,
      "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   );
   CREATE TABLE "UserRole" (
      "userId" text NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
      "roleId" text NOT NULL REFERENCES "Role"(id) ON DELETE RESTRICT,
      PRIMARY KEY ("userId", "roleId")
   );
   CREATE TABLE "InstallationState" (
      id text PRIMARY KEY,
      "completedAt" timestamp(3),
      version text,
      "primaryOwnerId" text
   );
   INSERT INTO "InstallationState" (id, "completedAt") VALUES ('default', CURRENT_TIMESTAMP);
`

/** Apply the migration the way `apply-sql.mjs` does: one statement at a time. */
async function migrate(db: PGlite) {
   for (const statement of splitStatements(SQL)) await db.exec(statement)
}

/**
 * One PostgreSQL instance for the whole file, reset per test.
 *
 * Creating an instance costs about 1.5 s (it unpacks a wasm build), and with
 * nine tests that was 13 s of setup in a suite whose per-test timeout is 20 s —
 * fine on a laptop, too close on a CI runner that is also writing coverage.
 * `DROP SCHEMA public CASCADE` is cheaper than a second boot and gives the same
 * clean slate.
 */
let shared: PGlite | null = null

async function instance() {
   shared ??= await PGlite.create()
   return shared
}

async function fresh() {
   const db = await instance()
   await db.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public;')
   await db.exec(SCHEMA)
   return db
}

async function tables(db: PGlite) {
   const { rows } = await db.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1`
   )
   return rows.map((row) => row.table_name)
}

/* Booting in-process PostgreSQL unpacks a wasm build: a few hundred ms on a
   laptop, several seconds on a cold CI runner that is also writing coverage.
   The default 20 s is for application code, not for starting a database. */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

beforeAll(async () => {
   await instance()
}, 60_000)

/* Booting in-process PostgreSQL unpacks a wasm build: a few hundred ms on a
   laptop, several seconds on a cold CI runner that is also writing coverage.
   The default 20 s is for application code, not for starting a database. */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

afterAll(async () => {
   await shared?.close()
   shared = null
})

beforeEach(() => {
   vi.clearAllMocks()
})

describe('merge-owner-into-user migration', () => {
   it('is not in the directory the build applies automatically', () => {
      /* The build is not the place for a DROP TABLE. `prisma/sql/` is applied
         by `scripts/vercel-build.sh` on every deploy — including a preview
         deploy of an unfinished branch. This file has to be run by an operator
         who has read it. */
      expect(() =>
         // eslint-disable-next-line security/detect-non-literal-fs-filename -- asserting the file is absent, repo-relative
         readFileSync(
            new URL(
               '../../../prisma/sql/2027-01-05-merge-owner-into-user.sql',
               import.meta.url
            )
         )
      ).toThrow()
   })

   it('is a single statement to the applier, guarded by dollar-quotes', () => {
      /* If `split-sql.mjs` split this at an internal semicolon, the applier
         would send PostgreSQL half a block and fail on every deploy. */
      const statements = splitStatements(SQL)
      expect(statements).toHaveLength(1)
      expect(statements[0].trimStart().startsWith('DO $$')).toBe(true)
   })

   it('returns before touching "Owner" when the table is already gone', () => {
      /* The guard has to be the first thing after BEGIN. A rewrite that moves it
         below the INSERT does not fail here but on the second deploy. */
      const body = SQL.slice(SQL.indexOf('BEGIN'))
      const guard = body.indexOf('to_regclass')
      const firstUse = body.indexOf('FROM "Owner"')
      expect(guard).toBeGreaterThan(-1)
      expect(guard).toBeLessThan(firstUse)
   })

   it('moves an administrator across, keeping its id', async () => {
      const db = await fresh()
      try {
         await db.query(
            `INSERT INTO "Owner" (id, email, name, "passwordHash") VALUES ($1,$2,$3,$4)`,
            ['owner-1', 'boss@shop.test', 'Boss', STORED_HASH]
         )

         await migrate(db)

          
         const { rows } = await db.query(
            `SELECT id, email, name, "passwordHash", "isCustomer", "isActive" FROM "User"`
         )
         expect(rows).toEqual([
            {
               id: 'owner-1',
               email: 'boss@shop.test',
               name: 'Boss',
               passwordHash: STORED_HASH,
               isCustomer: false,
               isActive: true,
            },
         ])
         expect(await tables(db)).not.toContain('Owner')
      } finally {
         /* The instance is shared; `fresh()` resets it. */
      }
   })

   it('leaves existing customers alone and does not make them administrators', async () => {
      const db = await fresh()
      try {
         await db.query(`INSERT INTO "User" (id, email, "isCustomer") VALUES ($1,$2,true)`, [
            'customer-1',
            'shopper@shop.test',
         ])
         await db.query(`INSERT INTO "Owner" (id, email) VALUES ($1,$2)`, [
            'owner-1',
            'boss@shop.test',
         ])

         await migrate(db)

         const { rows } = await db.query(
            `SELECT id, "isCustomer" FROM "User" ORDER BY id`
         )
         expect(rows).toEqual([
            { id: 'customer-1', isCustomer: true },
            { id: 'owner-1', isCustomer: false },
         ])

         const admins = await db.query(
            `SELECT "userId" FROM "UserRole" ORDER BY "userId"`
         )
         expect(admins.rows).toEqual([{ userId: 'owner-1' }])
      } finally {
         /* The instance is shared; `fresh()` resets it. */
      }
   })

   it('seeds the five roles the code matrix knows about', async () => {
      const db = await fresh()
      try {
         await db.query(`INSERT INTO "Owner" (id, email) VALUES ('o1','a@b.test')`)

         await migrate(db)

         const { rows } = await db.query<{ id: string; rank: number; isSystem: boolean }>(
            `SELECT id, rank, "isSystem" FROM "Role" ORDER BY rank DESC, id`
         )
         /* sales and catalog share rank 60, so the id breaks the tie: catalog
            sorts first. The *set* is what matters — pinned as an equality so a
            role added to one side and not the other fails here. */
         expect(rows.map((row) => row.id).toSorted((a, b) => a.localeCompare(b))).toEqual([
            'admin',
            'catalog',
            'owner',
            'sales',
            'support',
         ])
         expect(rows.every((row) => row.isSystem)).toBe(true)
      } finally {
         /* The instance is shared; `fresh()` resets it. */
      }
   })

   it('points InstallationState at the first administrator', async () => {
      const db = await fresh()
      try {
         await db.query(
            `INSERT INTO "Owner" (id, email, "createdAt") VALUES ('later','b@b.test','2026-01-02'), ('first','a@b.test','2026-01-01')`
         )

         await migrate(db)

         const { rows } = await db.query(
            `SELECT "primaryOwnerId" FROM "InstallationState" WHERE id = 'default'`
         )
         expect(rows).toEqual([{ primaryOwnerId: 'first' }])
      } finally {
         /* The instance is shared; `fresh()` resets it. */
      }
   })

   it('aborts on a collision and changes nothing', async () => {
      const db = await fresh()
      try {
         await db.query(`INSERT INTO "User" (id, email) VALUES ('customer-1','same@shop.test')`)
         await db.query(`INSERT INTO "Owner" (id, email) VALUES ('owner-1','SAME@shop.test')`)

         await expect(migrate(db)).rejects.toThrow(/collision/i)

         /* Both tables and both rows still there: a failed merge must leave the
            database exactly as it found it, not half-moved. */
         expect(await tables(db)).toEqual(expect.arrayContaining(['Owner', 'User']))
         const users = await db.query(`SELECT count(*)::int AS n FROM "User"`)
         const owners = await db.query(`SELECT count(*)::int AS n FROM "Owner"`)
         expect(users.rows[0]).toEqual({ n: 1 })
         expect(owners.rows[0]).toEqual({ n: 1 })
      } finally {
         /* The instance is shared; `fresh()` resets it. */
      }
   })

   it('is a no-op on the second run, so the next deploy still starts', async () => {
      const db = await fresh()
      try {
         await db.query(`INSERT INTO "Owner" (id, email) VALUES ('owner-1','boss@shop.test')`)

         await migrate(db)
         await expect(migrate(db)).resolves.toBeUndefined()

         const users = await db.query(`SELECT count(*)::int AS n FROM "User"`)
         expect(users.rows[0]).toEqual({ n: 1 })
      } finally {
         /* The instance is shared; `fresh()` resets it. */
      }
   })

   it('never stores a password in a column the panel can read', async () => {
      /* The four moved columns are nullable and `GET /api/admin/users` selects
         an explicit list that excludes them; this asserts the migration itself
         does not invent a value for a customer who never had one. */
      const db = await fresh()
      try {
         await db.query(`INSERT INTO "Owner" (id, email) VALUES ('owner-1','boss@shop.test')`)

         await migrate(db)

         const { rows } = await db.query(
            `SELECT "passwordHash", "passwordResetHash" FROM "User" WHERE id = 'owner-1'`
         )
         expect(rows).toEqual([{ passwordHash: null, passwordResetHash: null }])
      } finally {
         /* The instance is shared; `fresh()` resets it. */
      }
   })
})

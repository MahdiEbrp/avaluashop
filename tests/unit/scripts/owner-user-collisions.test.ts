import { PGlite } from '@electric-sql/pglite'
import {
   COLLISION_QUERIES,
   findCollisions,
   formatReport,
   tablePresence,
} from '@/../scripts/audit/owner-user-collisions.mjs'

/**
 * The merge of `Owner` into `User` is an `INSERT ... SELECT`, and `User.email`
 * and `User.phone` are both `@unique`. A single shared address therefore turns
 * into a `unique_violation` in the middle of the migration — after some rows
 * have moved, before `DROP TABLE` runs. This audit is the only thing standing
 * between an operator and a half-migrated database, so the queries themselves
 * are pinned here against a real PostgreSQL (PGlite), not mocked.
 *
 * What is asserted is the *set* of collisions, and specifically the cases that
 * a naive implementation gets wrong: an email that differs only by case, and a
 * phone that clashes while the email does not.
 */

/** Schema with both tables, as they exist today (see prisma/schema.prisma). */
const SCHEMA = `
   CREATE TABLE "User" (
      id     text PRIMARY KEY,
      email  text UNIQUE,
      phone  text UNIQUE,
      "isCustomer" boolean NOT NULL DEFAULT true
   );
   CREATE TABLE "Owner" (
      id    text PRIMARY KEY,
      email text UNIQUE,
      phone text UNIQUE
   );
`

/**
 * One instance for the file, reset per case.
 *
 * A fresh `PGlite.create()` costs ~1.5 s, and six tests spent most of their
 * time booting rather than asserting. Dropping the schema between cases gives
 * the same isolation for a fraction of the cost — which matters because the
 * suite runs with coverage on CI, where every second of setup is doubled.
 */
let shared: PGlite | null = null

async function withDatabase(
   rows: { users: (string | null)[][]; owners: (string | null)[][] },
   run: (db: PGlite) => Promise<void>
) {
   shared ??= await PGlite.create()
   const db = shared
   await db.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public;')
   try {
      await db.exec(SCHEMA)
      for (const [id, email, phone] of rows.users) {
         await db.query('INSERT INTO "User" (id, email, phone) VALUES ($1,$2,$3)', [
            id,
            email,
            phone,
         ])
      }
      for (const [id, email, phone] of rows.owners) {
         await db.query('INSERT INTO "Owner" (id, email, phone) VALUES ($1,$2,$3)', [
            id,
            email,
            phone,
         ])
      }
      await run(db)
   } finally {
      /* Shared; the next call resets it. */
   }
}

/* Booting in-process PostgreSQL unpacks a wasm build: a few hundred ms on a
   laptop, several seconds on a cold CI runner that is also writing coverage.
   The default 20 s is for application code, not for starting a database. */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

afterAll(async () => {
   await shared?.close()
   shared = null
})

describe('owner/user collision audit', () => {
   it('reports nothing when no address is shared', async () => {
      await withDatabase(
         {
            users: [['u1', 'a@x.com', '09120000001']],
            owners: [
               ['o1', 'b@x.com', '09120000002'],
               ['o2', 'c@x.com', null],
            ],
         },
         async (db) => {
            const collisions = await findCollisions(db)
            expect(collisions.email).toEqual([])
            expect(collisions.phone).toEqual([])
         }
      )
   })

   it('catches an email that differs only by case', async () => {
      await withDatabase(
         {
            users: [['u1', 'a@x.com', null]],
            owners: [['o1', 'A@X.COM', null]],
         },
         async (db) => {
            const { email } = await findCollisions(db)
            expect(email).toHaveLength(1)
            expect(email[0]).toMatchObject({ owner_id: 'o1', user_id: 'u1' })
         }
      )
   })

   it('catches a shared phone even when the emails differ', async () => {
      await withDatabase(
         {
            users: [['u1', 'a@x.com', '09120000001']],
            owners: [['o1', 'b@x.com', '09120000001']],
         },
         async (db) => {
            const collisions = await findCollisions(db)
            expect(collisions.email).toEqual([])
            expect(collisions.phone).toHaveLength(1)
            expect(collisions.phone[0]).toMatchObject({ owner_id: 'o1', user_id: 'u1' })
         }
      )
   })

   it('does not treat two NULL phones as a collision', async () => {
      /* `NULL = NULL` is NULL in SQL, but an audit that reported it would block
         every merge where either side simply has no phone. */
      await withDatabase(
         {
            users: [['u1', 'a@x.com', null]],
            owners: [['o1', 'b@x.com', null]],
         },
         async (db) => {
            const { phone } = await findCollisions(db)
            expect(phone).toEqual([])
         }
      )
   })

   it('detects table presence so a missing table is not read as "no collision"', async () => {
      await withDatabase({ users: [], owners: [] }, async (db) => {
         expect(await tablePresence(db)).toEqual({ has_owner: true, has_user: true })
      })

      /* The same instance, with nothing in it: `tablePresence` must not read a
         dropped table as "no collision", and a second boot is 1.5 s for no
         isolation the schema reset does not already give. */
      shared ??= await PGlite.create()
      await shared.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public;')
      expect(await tablePresence(shared)).toEqual({ has_owner: false, has_user: false })
   })

   it('renders a report an operator can act on', () => {
      const report = formatReport({
         email: [{ owner_id: 'o1', user_id: 'u1', value: 'A@X.COM' }],
         phone: [{ owner_id: 'o2', user_id: 'u1', value: '09120000001' }],
      })

      expect(report).toContain('EMAIL  owner o1 == user u1')
      expect(report).toContain('PHONE  owner o2 == user u1')
   })

   it('keeps the phone query exact and the email query case-insensitive', () => {
      /* A change from `lower(o.email)` to `o.email` would still pass the tests
         above only if the data happened to match; this pins the shape. */
      expect(COLLISION_QUERIES.email).toContain('lower(o.email) = lower(u.email)')
      expect(COLLISION_QUERIES.phone).toContain('o.phone = u.phone')
      expect(COLLISION_QUERIES.phone).toContain('o.phone IS NOT NULL')
   })
})

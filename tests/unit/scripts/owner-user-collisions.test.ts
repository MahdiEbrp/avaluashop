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

async function withDatabase(
   rows: { users: (string | null)[][]; owners: (string | null)[][] },
   run: (db: PGlite) => Promise<void>
) {
   const db = await PGlite.create()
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
      await db.close()
   }
}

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

      const empty = await PGlite.create()
      try {
         expect(await tablePresence(empty)).toEqual({ has_owner: false, has_user: false })
      } finally {
         await empty.close()
      }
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

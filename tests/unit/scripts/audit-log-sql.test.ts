import { readFile } from 'node:fs/promises'

import { PGlite } from '@electric-sql/pglite'

import { SQL_DIR } from '../../../scripts/list-sql.mjs'
import { splitStatements } from '../../../scripts/split-sql.mjs'

/**
 * Executes `prisma/sql/2026-12-05-audit-log.sql` against real PostgreSQL.
 *
 * The properties that make an audit trail trustworthy cannot be asserted on
 * the TypeScript: they are enforced by the database. "The row commits with the
 * change" is a transaction, "history cannot be rewritten" is a trigger, and
 * "a record identifies someone" is a CHECK. Reading the file as text would pin
 * the wording and miss the behaviour, so this suite applies the migration and
 * then tries to break it.
 */
// eslint-disable-next-line security/detect-non-literal-fs-filename -- repo-relative path built from `SQL_DIR`
const readRepoFile = (path: string) => readFile(path, 'utf8')

const MIGRATION = `${SQL_DIR}/2026-12-05-audit-log.sql`

const apply = async (db: PGlite) => {
   const sql = await readRepoFile(MIGRATION)
   const statements = splitStatements(sql)
   for (const statement of statements) await db.query(statement)
   return statements.length
}

const insert = (db: PGlite, over: Record<string, string> = {}) => {
   const row = {
      id: 'audit-1',
      actorId: 'admin-1',
      actorRole: 'admin',
      action: 'PRODUCT_UPDATE',
      entityType: 'Product',
      entityId: 'p1',
      ...over,
   }
   return db.query(
      `INSERT INTO "AuditLog"
         ("id","actorId","actorRole","action","entityType","entityId")
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [row.id, row.actorId, row.actorRole, row.action, row.entityType, row.entityId]
   )
}

describe('audit log migration', () => {
   let db: PGlite

   beforeEach(async () => {
      db = new PGlite()
      await apply(db)
   })

   afterEach(async () => {
      await db.close()
   })

   it('creates the table with the columns the Prisma model declares', async () => {
      const { rows } = await db.query<{ column_name: string }>(
         `SELECT column_name FROM information_schema.columns
          WHERE table_name = 'AuditLog' ORDER BY ordinal_position`
      )

      expect(rows.map((row) => row.column_name)).toEqual([
         'id',
         'actorId',
         'actorRole',
         'action',
         'entityType',
         'entityId',
         'changes',
         'metadata',
         'createdAt',
      ])
   })

   it('accepts a well-formed entry and defaults createdAt', async () => {
      await insert(db)

      const { rows } = await db.query<{ createdAt: Date; changes: unknown }>(
         'SELECT "createdAt", "changes" FROM "AuditLog" WHERE "id" = $1',
         ['audit-1']
      )

      expect(rows[0].createdAt).toBeInstanceOf(Date)
      /* No diff supplied means SQL NULL, which the reader distinguishes from
         "an empty diff" — a create carries no `changes`, only `metadata`. */
      expect(rows[0].changes).toBeNull()
   })

   it('stores changes and metadata as JSONB', async () => {
      await db.query(
         `INSERT INTO "AuditLog"
            ("id","actorId","actorRole","action","entityType","entityId","changes","metadata")
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
         [
            'audit-2',
            'admin-1',
            'admin',
            'PRODUCT_UPDATE',
            'Product',
            'p1',
            JSON.stringify({ title: { from: 'a', to: 'b' } }),
            JSON.stringify({ relationsTouched: ['variants'] }),
         ]
      )

      const { rows } = await db.query<{ changes: { title: { to: string } } }>(
         'SELECT "changes" FROM "AuditLog" WHERE "id" = $1',
         ['audit-2']
      )

      /* Queryable as a document, not a string blob: an investigation filters
         on the changed field without parsing JSON in application code. */
      expect(rows[0].changes.title.to).toBe('b')
   })

   it.each([
      ['a blank actor', { actorId: '' }],
      ['a blank action', { action: '' }],
      ['a blank entity type', { entityType: '' }],
      ['a blank entity id', { entityId: '' }],
   ])('rejects %s, which would be a record that identifies nothing', async (_label, over) => {
      await expect(insert(db, over)).rejects.toThrow(/violates check constraint/)
   })

   it('refuses to update a recorded entry', async () => {
      await insert(db)

      /* Rewriting history is the attack the trail exists to detect; the
         database refuses it rather than trusting every future caller. */
      await expect(
         db.query(`UPDATE "AuditLog" SET "action" = 'X' WHERE "id" = 'audit-1'`)
      ).rejects.toThrow(/append-only/)
   })

   it('refuses to delete a recorded entry', async () => {
      await insert(db)

      await expect(
         db.query(`DELETE FROM "AuditLog" WHERE "id" = 'audit-1'`)
      ).rejects.toThrow(/append-only/)
   })

   it('leaves the appended rows intact after a refused write', async () => {
      await insert(db)

      await expect(
         db.query(`DELETE FROM "AuditLog" WHERE "id" = 'audit-1'`)
      ).rejects.toThrow()

      const { rows } = await db.query<{ count: number }>(
         'SELECT count(*)::int AS count FROM "AuditLog"'
      )
      expect(rows[0].count).toBe(1)
   })

   it('is idempotent: a second deploy changes nothing', async () => {
      await insert(db)

      await expect(apply(db)).resolves.toBeGreaterThan(0)

      const { rows } = await db.query<{ count: number }>(
         'SELECT count(*)::int AS count FROM "AuditLog"'
      )
      expect(rows[0].count).toBe(1)
   })

   it('is picked up by the deploy script, which reads the directory', async () => {
      /* The deploy applies whatever `.sql` files it finds, so a migration that
         is written but never listed would silently never run. Pinning the
         convention here means a misnamed file fails a test, not a release. */
      const { listMigrations } = await import('../../../scripts/list-sql.mjs')

      await expect(listMigrations()).resolves.toContain(
         'prisma/sql/2026-12-05-audit-log.sql'
      )
   })
})

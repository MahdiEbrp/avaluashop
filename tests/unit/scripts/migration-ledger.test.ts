import {
   LEDGER_DDL,
   LEDGER_TABLE,
   partitionMigrations,
   recordStatement,
   shouldSkipApplied,
} from '../../../scripts/migration-ledger.mjs'
import { PGlite } from '@electric-sql/pglite'

/**
 * The ledger records what reached production and when.
 *
 * The interesting decision is what it does NOT do: it does not skip files
 * already recorded. This project revises already-applied migrations — the
 * search index grew a `pg_trgm` guard inside a file that had already run — and
 * a ledger that skipped them would leave that index missing forever, with only
 * a slow query as the symptom.
 */

const FILES = [
   'prisma/sql/2026-12-02-add-is-fast-delivery.sql',
   'prisma/sql/2026-12-03-admin-panel-redesign.sql',
]

describe('migration ledger — the audit record', () => {
   it('records a file by its basename, keeping the first timestamp', async () => {
      const db = new PGlite()
      await db.exec(LEDGER_DDL)

      const first = recordStatement(FILES[0])
      await db.query(first.text, first.values)

      const rows = await db.query<{ name: string; appliedAt: Date }>(
         `SELECT "name", "appliedAt" FROM "${LEDGER_TABLE}"`
      )
      expect(rows.rows).toHaveLength(1)
      expect(rows.rows[0].name).toBe('2026-12-02-add-is-fast-delivery.sql')

      /* A replay must not move the timestamp: the record says when the change
         FIRST reached the database. */
      await db.query(first.text, first.values)
      const after = await db.query<{ appliedAt: Date }>(
         `SELECT "appliedAt" FROM "${LEDGER_TABLE}"`
      )
      expect(after.rows).toHaveLength(1)
      expect(new Date(after.rows[0].appliedAt).getTime()).toBe(
         new Date(rows.rows[0].appliedAt).getTime()
      )

      await db.close()
   })

   it('is idempotent on the table itself, because the build runs it every time', async () => {
      const db = new PGlite()
      await db.exec(LEDGER_DDL)
      await expect(db.exec(LEDGER_DDL)).resolves.not.toThrow()
      await db.close()
   })
})

describe('migration ledger — what the build applies', () => {
   it('applies every file by default, even ones already recorded', () => {
      /* This is the whole point. A revised migration must still run. */
      const { apply, skipped, recorded } = partitionMigrations(
         FILES,
         ['2026-12-02-add-is-fast-delivery.sql'],
         false
      )

      expect(apply).toEqual(FILES)
      expect(skipped).toEqual([])
      /* …but the run still knows what was seen before, for the log. */
      expect(recorded).toEqual([FILES[0]])
   })

   it('skips recorded files only when explicitly asked', () => {
      const { apply, skipped } = partitionMigrations(
         FILES,
         ['2026-12-02-add-is-fast-delivery.sql'],
         true
      )

      expect(apply).toEqual([FILES[1]])
      expect(skipped).toEqual([FILES[0]])
   })

   it('applies everything on an empty ledger', () => {
      expect(partitionMigrations(FILES, [], true).apply).toEqual(FILES)
   })

   it('treats a renamed migration as new', () => {
      /* The ledger is keyed by filename, so renaming replays it. That is
         correct: the name is the identity, and a rename means the build no
         longer knows the old one ran. */
      const { apply } = partitionMigrations(
         FILES,
         ['2026-12-02-add-is-fast-delivery-renamed.sql'],
         true
      )

      expect(apply).toEqual(FILES)
   })
})

describe('migration ledger — the switch', () => {
   it('is off unless set to exactly "1"', () => {
      expect(shouldSkipApplied({})).toBe(false)
      expect(shouldSkipApplied({ MIGRATION_LEDGER_SKIP: '0' })).toBe(false)
      expect(shouldSkipApplied({ MIGRATION_LEDGER_SKIP: 'true' })).toBe(false)
      expect(shouldSkipApplied({ MIGRATION_LEDGER_SKIP: '1' })).toBe(true)
   })
})

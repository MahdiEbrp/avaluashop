import { readFile } from 'node:fs/promises'

import { PGlite } from '@electric-sql/pglite'

import { SQL_DIR } from '../../../scripts/list-sql.mjs'
import { splitStatements } from '../../../scripts/split-sql.mjs'

/**
 * Executes the attribute-groups migration against a real PostgreSQL.
 *
 * The rule from `AGENTS.md` is that a new file under `prisma/sql/` must be
 * *run*, not read: it is applied to production on every deploy under
 * `set -euo pipefail`, so a statement that raises stops the release. Reading
 * the text would have passed the first version of this migration, which
 * declared `RETURN` outside a function context and is accepted by nothing.
 *
 * The schema here is the narrow slice the migration touches. Everything else
 * in `prisma/schema.prisma` is irrelevant to it, and copying the whole schema
 * into the test would mean maintaining it twice.
 */
const MIGRATION = `${SQL_DIR}/2026-12-09-attribute-groups.sql`

/** The pre-migration shape: definitions exist, groups do not. */
const BEFORE_GROUPS = `
CREATE TABLE "AttributeDefinition" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT TRUE
);
INSERT INTO "AttributeDefinition" ("id","name","key") VALUES
  ('def-weight', 'وزن', 'weight'),
  ('def-color',  'رنگ',  'color');
`

/** The post-`db push` shape the migration backfills into. */
const AFTER_GROUPS = `
CREATE TABLE "AttributeGroup" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "sortOrder" INT NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
  "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX "AttributeGroup_name_key" ON "AttributeGroup" ("name");
ALTER TABLE "AttributeDefinition" ADD COLUMN "groupId" TEXT;
ALTER TABLE "AttributeDefinition" ADD COLUMN "isGlobal" BOOLEAN NOT NULL DEFAULT FALSE;
`

async function applyMigration(db: PGlite) {
   /* The literal is inline rather than passed in: `security/detect-non-literal
      -fs-filename` cannot prove a parameter is repo-relative, and it is right
      not to try. */
   // eslint-disable-next-line security/detect-non-literal-fs-filename -- repo-relative, built from SQL_DIR
   const sql = await readFile(MIGRATION, 'utf8')
   for (const statement of splitStatements(sql)) {
      await db.exec(statement)
   }
}

describe('2026-12-09-attribute-groups.sql', () => {
   it('seeds a starter group and leaves existing attributes ungrouped', async () => {
      const db = new PGlite()
      try {
         await db.exec(BEFORE_GROUPS)
         await db.exec(AFTER_GROUPS)
         await applyMigration(db)

         const groups = await db.query<{ name: string; sortOrder: number }>(
            'SELECT "name", "sortOrder" FROM "AttributeGroup" ORDER BY "sortOrder"'
         )
         expect(groups.rows).toEqual([{ name: 'مشخصات کلی', sortOrder: 0 }])

         /* Deliberately ungrouped: promoting each attribute to its own group
            would reproduce the twelve-boxes problem the redesign exists to
            fix. «سایر مشخصات» renders them as one table instead. */
         const definitions = await db.query<{ groupId: string | null }>(
            'SELECT "groupId" FROM "AttributeDefinition"'
         )
         expect(definitions.rows).toEqual([{ groupId: null }, { groupId: null }])
      } finally {
         await db.close()
      }
   })

   it('is idempotent — the directory re-runs on every deploy', async () => {
      const db = new PGlite()
      try {
         await db.exec(BEFORE_GROUPS)
         await db.exec(AFTER_GROUPS)

         await applyMigration(db)
         await applyMigration(db)
         await applyMigration(db)

         const count = await db.query<{ n: number }>(
            'SELECT COUNT(*)::int AS n FROM "AttributeGroup"'
         )
         /* The unique index on `name` is what makes the second run safe; a
            plain INSERT would raise and fail the deploy. */
         expect(count.rows[0].n).toBe(1)
      } finally {
         await db.close()
      }
   })

   it('does not overwrite a group an operator already created', async () => {
      const db = new PGlite()
      try {
         await db.exec(BEFORE_GROUPS)
         await db.exec(AFTER_GROUPS)
         await db.exec(`INSERT INTO "AttributeGroup" ("id","name","sortOrder")
                        VALUES ('ag-screen', 'صفحه‌نمایش', 5)`)

         await applyMigration(db)

         const groups = await db.query<{ name: string }>(
            'SELECT "name" FROM "AttributeGroup" ORDER BY "sortOrder"'
         )
         /* A database that already has groups is not fresh, and seeding it
            would mix a default section into someone's curated order. */
         expect(groups.rows).toEqual([{ name: 'صفحه‌نمایش' }])
      } finally {
         await db.close()
      }
   })

   it('skips cleanly when db push has not created the table yet', async () => {
      const db = new PGlite()
      try {
         await db.exec(BEFORE_GROUPS)

         /* No `AttributeGroup` table: the NOTICE path. Raising here would
            fail a deploy on a database that simply has not been pushed yet,
            which is the order the runbook actually uses. */
         await expect(applyMigration(db)).resolves.toBeUndefined()
      } finally {
         await db.close()
      }
   })
})

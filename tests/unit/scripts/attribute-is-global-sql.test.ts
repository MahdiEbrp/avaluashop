import { readFile } from 'node:fs/promises'

import { PGlite } from '@electric-sql/pglite'

import { SQL_DIR } from '../../../scripts/list-sql.mjs'
import { splitStatements } from '../../../scripts/split-sql.mjs'

/**
 * Executes the `isGlobal` migration against a real PostgreSQL.
 *
 * This file exists because of a production failure, and the failure is the
 * whole point of the test:
 *
 *     P2022: The column `isGlobal of relation AttributeDefinition` does not
 *     exist in the current database.
 *
 * `scripts/vercel-build.sh` applies `prisma/sql/` and does **not** run
 * `prisma db push`. The specs redesign added `isGlobal` and the
 * `AttributeGroup` table to `schema.prisma` and to `db push` (which is what
 * development and CI use) but no SQL file carried them, so production ran
 * new code against an old table.
 *
 * The rule from `AGENTS.md` — a new file under `prisma/sql/` must be *run*,
 * not read — is why this executes against PGlite rather than asserting on
 * text: a statement that raises under `set -euo pipefail` stops the release.
 */

const MIGRATION = `${SQL_DIR}/2026-12-10-attribute-is-global.sql`

/** The shape production actually had: no `isGlobal`, no group table. */
const BEFORE = `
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

async function isGlobalColumn(db: PGlite) {
   const result = await db.query<{ is_nullable: string; column_default: string }>(
      `SELECT "is_nullable", "column_default"
         FROM information_schema.columns
        WHERE "table_name" = 'AttributeDefinition'
          AND "column_name" = 'isGlobal'`
   )
   return result.rows[0]
}

describe('2026-12-10-attribute-is-global.sql', () => {
   it('adds the column production was missing', async () => {
      const db = new PGlite()
      try {
         await db.exec(BEFORE)

         /* The pre-condition of the bug: the column is genuinely absent, so a
            later `SELECT ... isGlobal` is what P2022 came from. */
         await expect(
            db.query('SELECT "isGlobal" FROM "AttributeDefinition"')
         ).rejects.toThrow()

         await applyMigration(db)

         /* NOT NULL with a DEFAULT, so `prisma.attributeDefinition.create()`
            can omit the field entirely — which is what the failing call did. */
         expect(await isGlobalColumn(db)).toEqual({
            is_nullable: 'NO',
            column_default: 'false',
         })
      } finally {
         await db.close()
      }
   })

   it('creates the group table that only db push ever made', async () => {
      const db = new PGlite()
      try {
         await db.exec(BEFORE)
         await applyMigration(db)

         const groups = await db.query<{ table_name: string }>(
            `SELECT "table_name" FROM information_schema.tables
              WHERE "table_name" = 'AttributeGroup'`
         )
         expect(groups.rows).toHaveLength(1)

         /* The unique index is what makes a re-run of the seed in
            2026-12-09 safe, so it has to exist on this path too. */
         const indexes = await db.query<{ indexname: string }>(
            `SELECT "indexname" FROM pg_indexes WHERE "tablename" = 'AttributeGroup'`
         )
         const names = indexes.rows.map((row) => row.indexname)
         expect(names).toContain('AttributeGroup_name_key')
         expect(names).toContain('AttributeGroup_isActive_sortOrder_idx')
      } finally {
         await db.close()
      }
   })

   it('does not promote an existing definition to «global»', async () => {
      const db = new PGlite()
      try {
         await db.exec(BEFORE)
         await applyMigration(db)

         /* A global attribute applies to *every* category. Backfilling the
            existing rows to `true` would put «وزن» on every product in the
            shop — a data change disguised as a schema one. */
         const rows = await db.query<{ isGlobal: boolean }>(
            'SELECT "isGlobal" FROM "AttributeDefinition" ORDER BY "id"'
         )
         expect(rows.rows).toEqual([{ isGlobal: false }, { isGlobal: false }])
      } finally {
         await db.close()
      }
   })

   it('is idempotent — the directory re-runs on every deploy', async () => {
      const db = new PGlite()
      try {
         await db.exec(BEFORE)
         await applyMigration(db)
         await applyMigration(db)
         await applyMigration(db)

         expect(await isGlobalColumn(db)).toBeDefined()
      } finally {
         await db.close()
      }
   })

   it('applies cleanly when db push already created everything', async () => {
      const db = new PGlite()
      try {
         /* The CI and local path: `prisma db push` ran first, so the column
            and the table are already there. The migration must be a no-op,
            not a duplicate-constraint failure. */
         await db.exec(BEFORE)
         await db.exec(`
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
            ALTER TABLE "AttributeDefinition"
              ADD CONSTRAINT "AttributeDefinition_groupId_fkey"
              FOREIGN KEY ("groupId") REFERENCES "AttributeGroup"("id")
              ON DELETE SET NULL ON UPDATE CASCADE;
         `)

         await expect(applyMigration(db)).resolves.toBeUndefined()
      } finally {
         await db.close()
      }
   })

   it('adds the group foreign key when groupId exists but the constraint does not', async () => {
      const db = new PGlite()
      try {
         await db.exec(BEFORE)
         await db.exec('ALTER TABLE "AttributeDefinition" ADD COLUMN "groupId" TEXT')
         await applyMigration(db)

         /* Deleting a section degroups its attributes rather than deleting
            them; without `ON DELETE SET NULL` the delete would fail instead. */
         await db.exec(`INSERT INTO "AttributeGroup" ("id","name","updatedAt")
                        VALUES ('ag-1', 'مشخصات کلی', NOW())`)
         await db.exec(`UPDATE "AttributeDefinition" SET "groupId" = 'ag-1'
                        WHERE "id" = 'def-weight'`)
         await db.exec(`DELETE FROM "AttributeGroup" WHERE "id" = 'ag-1'`)

         const row = await db.query<{ groupId: string | null }>(
            `SELECT "groupId" FROM "AttributeDefinition" WHERE "id" = 'def-weight'`
         )
         expect(row.rows).toEqual([{ groupId: null }])
      } finally {
         await db.close()
      }
   })
})

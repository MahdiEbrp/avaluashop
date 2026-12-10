-- `AttributeDefinition.isGlobal` and the `AttributeGroup` table, as additive,
-- idempotent SQL.
--
-- Why this file exists at all — the bug it repairs:
--
-- The specs redesign added two things to the schema that production never got.
-- The build entrypoint (`scripts/vercel-build.sh`) applies the files in
-- `prisma/sql/` and nothing else: it does **not** run `prisma db push`, on
-- purpose, because the SQL in this directory is the reviewed, replayable
-- change log and `db push` on a live database is not. So a schema change that
-- only lands in `schema.prisma` ships code that writes columns the database
-- does not have.
--
-- `2026-12-09-attribute-groups.sql` covered `groupId` — and its own guarded
-- `CREATE INDEX` statements — but not `isGlobal`, and the `AttributeGroup`
-- table itself was only ever created by `db push`. Production therefore had
-- `groupId` and no `isGlobal`, and every admin save failed with:
--
--     P2022: The column `isGlobal of relation AttributeDefinition` does not
--     exist in the current database.
--
-- This file closes that gap. It is written the way the rest of the directory
-- is: guarded on `information_schema`, so a database that already has the
-- table and column (a local one built by `db push`, CI, or a deployed one
-- after this file) re-runs it as a no-op.
--
-- Ordering matters and the names enforce it: `list-sql.mjs` sorts by the
-- `YYYY-MM-DD-` prefix, so this file runs after `attribute-groups.sql`.
-- Everything here is `ADD COLUMN ... DEFAULT` / `CREATE TABLE IF NOT EXISTS`
-- with no backfill that could touch an existing row's data.

DO $$
BEGIN
    /* The section table. `db push` creates this from the schema; a database
       that only ever saw the SQL directory never got it. */
    CREATE TABLE IF NOT EXISTS "AttributeGroup" (
        "id"        TEXT    NOT NULL,
        "name"      TEXT    NOT NULL,
        "sortOrder" INTEGER NOT NULL DEFAULT 0,
        "isActive"  BOOLEAN NOT NULL DEFAULT TRUE,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL,
        CONSTRAINT "AttributeGroup_pkey" PRIMARY KEY ("id")
    );

    /* `name` is the operator-visible label and the backfill's key, so it is
       unique — the same constraint the schema declares. */
    CREATE UNIQUE INDEX IF NOT EXISTS "AttributeGroup_name_key"
        ON "AttributeGroup" ("name");

    /* The admin list orders by this pair. */
    CREATE INDEX IF NOT EXISTS "AttributeGroup_isActive_sortOrder_idx"
        ON "AttributeGroup" ("isActive", "sortOrder");

    /* The column the production error names. `DEFAULT FALSE` with
       `NOT NULL` is safe on a populated table in PostgreSQL 11+: the default
       is stored, not rewritten row by row, and no existing definition is
       silently promoted to «applies everywhere» — which for a global would be
       a data change, not a schema one. */
    ALTER TABLE "AttributeDefinition"
        ADD COLUMN IF NOT EXISTS "isGlobal" BOOLEAN NOT NULL DEFAULT FALSE;

    /* The foreign key and index for `groupId` *when the table exists*. The
       2026-12-09 file created the index but could not create the constraint,
       because a constraint needs both tables present. Guarded on the column
       for the same reason that file was: on a database that has not been
       pushed yet, `AttributeGroup` does not exist and an unguarded `ALTER
       TABLE ... ADD CONSTRAINT` would fail the deploy. */
    IF EXISTS (
        SELECT 1
          FROM information_schema.columns
         WHERE table_name = 'AttributeDefinition'
           AND column_name = 'groupId'
    ) AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'AttributeDefinition_groupId_fkey'
    ) THEN
        ALTER TABLE "AttributeDefinition"
            ADD CONSTRAINT "AttributeDefinition_groupId_fkey"
            FOREIGN KEY ("groupId") REFERENCES "AttributeGroup"("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

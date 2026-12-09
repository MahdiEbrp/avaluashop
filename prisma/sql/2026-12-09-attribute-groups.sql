-- Attribute groups: what the PDP spec table was always missing.
--
-- The spec table used to key its sections by `AttributeDefinition.key`, which
-- means every attribute became a section of its own: a product with twelve
-- attributes rendered twelve one-row boxes, each with a heading identical to
-- its single row («وزن / وزن»). The storefront compensated by hardcoding
-- «سایر مشخصات» and «بله/خیر» in the page, in Persian, which is exactly the
-- kind of string that rots.
--
-- The fix is two columns:
--
--   * `AttributeGroup` — a titled, ordered section.
--   * `AttributeDefinition.groupId` — nullable, `ON DELETE SET NULL`, so
--     deleting a group de-groupings its attributes instead of deleting them.
--     An attribute without a group falls into the «سایر مشخصات» bucket.
--
-- `db push` creates the table and both columns. This file exists for the part
-- `db push` cannot do on a live database: the backfill.
--
-- Backfill policy: an attribute that already had a *meaningful* implicit
-- section on the storefront gets a real group named after… itself, with the
-- row label dropped. But the old sections were per-attribute and therefore
-- indistinguishable from their row, so promoting all of them would just
-- reproduce the twelve-boxes problem with twelve groups.
--
-- So the backfill is deliberately a no-op on definitions: every attribute
-- starts ungrouped and lands in «سایر مشخصات», which renders as one table.
-- That is strictly better than twelve, and the operator can group them from
-- /admin/attributes. The only thing written here is the seed group that the
-- admin ships with, so the new page has an example to show.
--
-- Idempotent: the directory re-runs on every deploy.

DO $$
BEGIN
    IF to_regclass('"AttributeGroup"') IS NULL THEN
        RAISE NOTICE 'AttributeGroup does not exist yet; db push has not run. Skipping.';
        RETURN;
    END IF;

    /* One starter group, by name, only on a database that has none. `IF NOT
       EXISTS` plus the unique index on `name` keeps a re-run silent. */
    IF NOT EXISTS (SELECT 1 FROM "AttributeGroup") THEN
        INSERT INTO "AttributeGroup" ("id", "name", "sortOrder", "isActive", "createdAt", "updatedAt")
        VALUES (
            'agroup_general',
            'مشخصات کلی',
            0,
            TRUE,
            NOW(),
            NOW()
        );
    END IF;
END $$;

-- The storefront and the admin list both filter on `isActive` and order by
-- `sortOrder`. `db push` creates these from the schema; the statements below
-- are the idempotent twin so a database built by hand gets them too.
--
-- They are guarded on the *column*, not the table. `prisma/sql/` runs before
-- `db push` in the release runbook, so on a database that has not been pushed
-- yet the table exists (from the previous release) while `groupId` does not —
-- and an unguarded `CREATE INDEX` on a missing column fails the deploy. The
-- first version of this file did exactly that, and the PGlite test caught it.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
          FROM information_schema.columns
         WHERE table_name = 'AttributeDefinition'
           AND column_name = 'groupId'
    ) THEN
        CREATE INDEX IF NOT EXISTS "AttributeDefinition_groupId_idx"
            ON "AttributeDefinition" ("groupId");
    END IF;

    IF EXISTS (
        SELECT 1
          FROM information_schema.columns
         WHERE table_name = 'AttributeDefinition'
           AND column_name = 'isActive'
    ) THEN
        CREATE INDEX IF NOT EXISTS "AttributeDefinition_isActive_idx"
            ON "AttributeDefinition" ("isActive");
    END IF;
END $$;

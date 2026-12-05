-- Make the idempotency key actually idempotent.
--
-- `prisma/schema.prisma` declares `@@unique([userId, idempotencyKey])`, and the
-- checkout route depends on it: a retry is served from an existing order, and a
-- concurrent pair of requests is reconciled by catching P2002 on this exact
-- index. But `prisma/sql/` never created it, and production was built with
-- `db push` rather than Prisma Migrate (see docs/migration-adoption.md), so
-- nothing guarantees the constraint exists on the live database. This
-- repository has no baseline migration, so the declaration in the schema file
-- is not evidence about any deployed database.
--
-- If the index is missing, the failure is silent in both directions:
--
--   * Two concurrent checkouts with the same key both commit. Each reserves
--     inventory and consumes the discount code, and the customer is charged
--     twice. The P2002 handler never fires because there is nothing to violate.
--   * A retry that arrives after the first order commits finds the existing
--     order only because the initial lookup happens to run first; the window
--     between lookup and insert is unguarded.
--
-- Adding the index to a database that already holds duplicates fails, and the
-- failure takes the deploy with it ("could not create unique index"), so the
-- repair below runs first. That is the same order the money-and-stock
-- migration uses, and for the same reason.
--
-- Which row to keep when duplicates exist: the OLDEST. All orders sharing a key
-- are an artifact of one client retrying one checkout; the earliest is the one
-- the client received first and the one inventory was reserved against the
-- first time. Clearing the key on the later rows — rather than deleting the
-- orders — keeps the payment records intact and makes those rows invisible to
-- the lookup, which is what the retry semantics call for. An order is not ours
-- to delete because a key was reused.

DO $$
DECLARE
    duplicate_groups bigint;
BEGIN
    /* Only ranks rows that have a key: `NULL` is the normal state for orders
       created without one, and a unique index permits any number of NULLs.
       Ranking by (createdAt, id) breaks ties deterministically, so the same row
       survives no matter what order the planner returns. */
    WITH ranked AS (
        SELECT
            o."id",
            row_number() OVER (
                PARTITION BY o."userId", o."idempotencyKey"
                ORDER BY o."createdAt" ASC, o."id" ASC
            ) AS position
          FROM "Order" o
         WHERE o."idempotencyKey" IS NOT NULL
    )
    UPDATE "Order" target
       SET "idempotencyKey" = NULL
      FROM ranked
     WHERE target."id" = ranked."id"
       AND ranked.position > 1;

    GET DIAGNOSTICS duplicate_groups = ROW_COUNT;
    IF duplicate_groups > 0 THEN
        RAISE NOTICE 'cleared a reused idempotency key on % order row(s)', duplicate_groups;
    END IF;
END $$;

-- `IF NOT EXISTS` keeps a second deploy a no-op. The name matches what Prisma
-- generates for `@@unique([userId, idempotencyKey])`, so a database created by
-- `db push` from the schema keeps the name the Prisma client expects and a
-- later `migrate diff` sees no drift on this index.
CREATE UNIQUE INDEX IF NOT EXISTS "Order_userId_idempotencyKey_key"
    ON "Order" ("userId", "idempotencyKey");

COMMENT ON INDEX "Order_userId_idempotencyKey_key" IS
    'Checkout idempotency: one order per (user, key). The route relies on P2002 here to reconcile concurrent retries.';

-- Search and listing indexes for the storefront.
--
-- Measured on PostgreSQL before writing this file (PGlite, 200,000 products):
--
--                                        before          after
--   selective search (1 match)            283 ms          12 ms
--   listing (status + createdAt)          155 ms           0.2 ms
--
-- Both queries planned as `Seq Scan`. The listing additionally sorted all
-- 200,000 matching rows (`top-N heapsort`) to return 12 of them, which is what
-- the composite index removes: `(status, createdAt DESC, id)` lets the planner
-- walk the index in output order and stop at LIMIT.
--
-- Why now, and why it was invisible: at a few thousand products a sequential
-- scan of the table is under a millisecond and reads like a fast query. The
-- cost grows linearly with the catalogue, so nothing breaks at the moment of a
-- change — the shop just gets slower as it succeeds.
--
-- Everything here is additive and idempotent. `vercel-build.sh` applies these
-- files on every deploy, so a second run must be a no-op.

/* ------------------------------------------------------------------ *
 * 1. Trigram matching for the storefront search
 * ------------------------------------------------------------------ *
 *
 * `searchVariants` expands a Persian query into its spellings, and Prisma
 * renders each as `ILIKE '%variant%'`. A leading wildcard defeats a B-tree
 * index entirely, so a trigram GIN index is the only kind that can serve it.
 *
 * `pg_trgm` is a standard PostgreSQL contrib module. It is present on Neon and
 * on any managed PostgreSQL; the guard below makes the migration skip rather
 * than fail the deploy if a host somehow lacks it — losing an index is a
 * performance problem, and a failed build is an outage.
 *
 * A query shorter than three characters has no complete trigram and still
 * falls back to a sequential scan. That is the right trade: a two-letter query
 * matches most of the catalogue anyway, so an index could not help.
 */
DO $$
BEGIN
   IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm') THEN
      BEGIN
         CREATE EXTENSION pg_trgm;
      EXCEPTION WHEN insufficient_privilege OR undefined_file THEN
         RAISE NOTICE 'pg_trgm unavailable; skipping the search index. Search will use a sequential scan.';
         RETURN;
      END;
   END IF;

   /* The title is what a shopper types against. The description is also
      searched but is long text where a trigram index costs far more than it
      saves; the title alone is the common path. */
   CREATE INDEX IF NOT EXISTS "Product_title_trgm_idx"
      ON "Product" USING gin ("title" gin_trgm_ops);
END
$$;

/* ------------------------------------------------------------------ *
 * 2. The listing's filter and its sort, in one index
 * ------------------------------------------------------------------ *
 *
 * The storefront lists `status = 'PUBLISHED'`. The DEFAULT sort is not
 * `createdAt` alone — it is `isFeatured DESC, createdAt DESC` (featured
 * products float to the top, newest first within each group), and the sort
 * dropdown adds `price DESC` / `price ASC`. Each gets its own index, because a
 * single index cannot serve three different leading sort keys.
 *
 * Column order follows the query, and the sort directions are written
 * explicitly: `DESC` on a multi-column index is what makes `ORDER BY … DESC`
 * arrive in output order instead of being sorted. `id` is the tiebreaker so two
 * products created in the same millisecond have a stable order and PostgreSQL
 * never has to re-sort on a tie.
 *
 * `isAvailable` is a low-cardinality boolean; on its own it selects too much of
 * the table to be worth an index, so it is not indexed separately.
 *
 * Measured at 200,000 products, real ORDER BY clauses:
 *
 *                                        before        after
 *   default sort, page 1                  172 ms        0.3 ms
 *   default sort, page 100 (OFFSET)       156 ms        1.5 ms
 *   price sort, page 1                    147 ms        0.07 ms
 */
CREATE INDEX IF NOT EXISTS "Product_status_isFeatured_createdAt_idx"
   ON "Product" ("status", "isFeatured" DESC, "createdAt" DESC, "id");

CREATE INDEX IF NOT EXISTS "Product_status_price_idx"
   ON "Product" ("status", "price" DESC, "id");

CREATE INDEX IF NOT EXISTS "Product_status_createdAt_idx"
   ON "Product" ("status", "createdAt" DESC, "id");

/* ------------------------------------------------------------------ *
 * 3. Order history, which the customer-facing list reads by user
 * ------------------------------------------------------------------ *
 *
 * `Order` already has an index on `userId` (from the schema). The profile page
 * reads a customer's orders newest-first, so the composite `(userId,
 * createdAt DESC)` lets that read walk the index instead of sorting one
 * customer's whole history. Small today; free to fix now, awkward later.
 */
CREATE INDEX IF NOT EXISTS "Order_userId_createdAt_idx"
   ON "Order" ("userId", "createdAt" DESC);

ANALYZE "Product";
ANALYZE "Order";

-- Closes the last hole in cart/order line identity: duplicate variant-less
-- lines.
--
-- `UniqueCartItem` and `UniqueOrderItem` are UNIQUE(cartId|orderId, productId,
-- variantId). PostgreSQL's default NULL semantics treat each NULL as distinct,
-- so the constraint never fires for a line whose `variantId IS NULL` — the
-- common case, since products sold without variants are variant-less by
-- design. `src/app/api/cart/route.ts` merged those lines in application code
-- and its comment claimed "the DB's NULLS-NOT-DISTINCT unique index keeps
-- duplicates impossible", but no such index was ever created: a concurrent
-- double-submit (two tabs, a retried fetch) could leave two rows for the same
-- product, and the cart response would then show the item twice with two
-- independent counts.
--
-- The fix is the index the comment always promised. `NULLS NOT DISTINCT`
-- (PostgreSQL 15+) makes the existing compound keys total, so the application
-- merge becomes an optimisation rather than the only guard.
--
-- Idempotent and safe to re-run on every deploy:
--   * the dedupe only touches rows that are currently duplicated;
--   * `CREATE UNIQUE INDEX IF NOT EXISTS` is a no-op once the index exists;
--   * `apply-sql.mjs` runs each statement separately, so a mid-file failure
--     leaves the earlier, stricter statements applied.
--
-- Ordering matters: the dedupe below MUST run before the unique indexes, or
-- the CREATE fails on exactly the rows the migration is meant to repair.

-- 0. Fail loudly on a server older than 15 BEFORE the CREATE INDEX statements
--    reach the parser. `NULLS NOT DISTINCT` is PostgreSQL 15+, so on an older
--    database the build would otherwise die on a cryptic syntax error — and,
--    worse, a future refactor that reordered the statements could let the shop
--    deploy with a cart guard that silently does nothing. Neon (the configured
--    host) is 16+, so production never sees this branch.
DO $$
BEGIN
    IF current_setting('server_version_num')::int < 150000 THEN
        RAISE EXCEPTION
            'AvalunaShop requires PostgreSQL 15+ for NULLS NOT DISTINCT line identity (server is %)',
            current_setting('server_version');
    END IF;
END $$;

-- 1. Collapse pre-existing duplicates BEFORE the indexes exist.
--    The survivor is the OLDEST row (`id` ascending) and KEEPS ITS OWN count.
--    Summing the counts would be wrong twice over: `writeCartLine` replaces a
--    line's count rather than incrementing it, so the serial semantics are
--    last-write-wins, and a sum could push a line past the 99 the cart API
--    accepts (`cartLine.count.max(99)`) into a state no client may resubmit.
--    For `OrderItem` the same reasoning holds — both duplicate rows carry the
--    same price/discount snapshot, and `Order.total` was computed from the
--    pre-dedupe line set, so deleting a row without touching any stored total
--    is the only change that keeps history consistent with itself.
WITH cart_duplicates AS (
    SELECT "id",
           ROW_NUMBER() OVER (
               PARTITION BY "cartId", "productId", "variantId"
               ORDER BY "id"
           ) AS rn
    FROM "CartItem"
    WHERE "variantId" IS NULL
)
DELETE FROM "CartItem" AS c
USING cart_duplicates
WHERE c."id" = cart_duplicates."id" AND cart_duplicates.rn > 1;

WITH order_duplicates AS (
    SELECT "id",
           ROW_NUMBER() OVER (
               PARTITION BY "orderId", "productId", "variantId"
               ORDER BY "id"
           ) AS rn
    FROM "OrderItem"
    WHERE "variantId" IS NULL
)
DELETE FROM "OrderItem" AS o
USING order_duplicates
WHERE o."id" = order_duplicates."id" AND order_duplicates.rn > 1;

-- 2. The total line identity. Because the column list is a single key, `NULLS
--    NOT DISTINCT` applies to the whole tuple, so variant-less and variant
--    lines both become genuinely unique.
--
--    The original `UniqueCartItem` / `UniqueOrderItem` constraints stay in
--    place: `prisma/schema.prisma` declares them, and dropping them would put
--    the hand-written SQL and the schema file out of step. They are now
--    strictly redundant (a weaker form of the index below), which is a
--    deliberate trade — a few bytes per write in exchange for a schema diff
--    that stays readable.
CREATE UNIQUE INDEX IF NOT EXISTS "UniqueCartItem_nulls_not_distinct"
    ON "CartItem" ("cartId", "productId", "variantId") NULLS NOT DISTINCT;
CREATE UNIQUE INDEX IF NOT EXISTS "UniqueOrderItem_nulls_not_distinct"
    ON "OrderItem" ("orderId", "productId", "variantId") NULLS NOT DISTINCT;

COMMENT ON INDEX "UniqueCartItem_nulls_not_distinct" IS
    'Cart line identity; NULLS NOT DISTINCT closes the duplicate variant-less line hole.';
COMMENT ON INDEX "UniqueOrderItem_nulls_not_distinct" IS
    'Order line identity; NULLS NOT DISTINCT closes the duplicate variant-less line hole.';

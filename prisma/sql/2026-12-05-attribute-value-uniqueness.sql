-- Closes the last Phase 2 hole: duplicate attribute values.
--
-- `ProductAttributeValue` had no uniqueness of any kind. A product could carry
-- two rows for the same attribute and the same option, and nothing objected:
--
--   * `MULTI_SELECT` legitimately stores **one row per selected option**, so
--     `optionIds: ['red', 'red']` from a form (or a retried submit, or a
--     client that appended instead of replaced) wrote the same pair twice. The
--     product page then rendered «قرمز» twice in its spec table, and the
--     storefront filter matched the same product twice for one facet value.
--   * For the scalar types (TEXT, NUMBER, BOOLEAN, DATE) `optionId` is NULL,
--     so even a plain `UNIQUE` would not fire: PostgreSQL treats each NULL as
--     distinct, and a product could accumulate an unbounded number of values
--     for one attribute with the *last* one winning on read — a silent
--     disagreement between what the admin saw and what the store showed.
--
-- The fix is one total key on the tuple that identifies a value:
-- `(productId, definitionId, optionId)` with `NULLS NOT DISTINCT`. It says
-- exactly what the domain says — "a product has a given option of a given
-- attribute at most once, and a given scalar attribute at most once" — without
-- breaking MULTI_SELECT, which a plain `(productId, definitionId)` key would
-- (it would allow only one selected option).
--
-- Idempotent and safe to re-run on every deploy:
--   * the dedupe only touches rows that are currently duplicated;
--   * `CREATE UNIQUE INDEX IF NOT EXISTS` is a no-op once the index exists.
--
-- Ordering matters: the dedupe MUST run before the index, or the CREATE fails
-- on exactly the rows the migration is meant to repair.

-- 0. Fail loudly on a server older than 15 BEFORE the CREATE INDEX reaches the
--    parser. `NULLS NOT DISTINCT` is PostgreSQL 15+; on an older database the
--    build would otherwise die on a cryptic syntax error. Neon (the configured
--    host) is 16+, so production never sees this branch. Same guard as the
--    cart/order line-identity migration, for the same reason.
DO $$
BEGIN
    IF current_setting('server_version_num')::int < 150000 THEN
        RAISE EXCEPTION
            'AvalunaShop requires PostgreSQL 15+ for NULLS NOT DISTINCT attribute values (server is %)',
            current_setting('server_version');
    END IF;
END $$;

-- 1. Collapse pre-existing duplicates BEFORE the index exists.
--    The survivor is the OLDEST row (`id` ascending). Values are identical by
--    definition — the key covers every column that distinguishes them — so
--    there is nothing to merge, only a redundant row to drop. `createdAt` is
--    not part of the key because two rows written in the same millisecond by
--    the same submit are exactly the case being repaired.
WITH attribute_duplicates AS (
    SELECT "id",
           ROW_NUMBER() OVER (
               PARTITION BY "productId", "definitionId", "optionId"
               ORDER BY "id"
           ) AS rn
    FROM "ProductAttributeValue"
)
DELETE FROM "ProductAttributeValue" AS v
USING attribute_duplicates
WHERE v."id" = attribute_duplicates."id" AND attribute_duplicates.rn > 1;

-- 2. One value per (product, attribute, option); a scalar attribute has at
--    most one NULL-option row. `NULLS NOT DISTINCT` is what makes the
--    scalar half of that sentence true — without it the index would silently
--    permit unlimited TEXT/NUMBER rows, which is the state this migration
--    exists to end.
CREATE UNIQUE INDEX IF NOT EXISTS "ProductAttributeValue_productId_definitionId_optionId_key"
    ON "ProductAttributeValue" ("productId", "definitionId", "optionId") NULLS NOT DISTINCT;

COMMENT ON INDEX "ProductAttributeValue_productId_definitionId_optionId_key" IS
    'One value per product/attribute/option; NULLS NOT DISTINCT makes scalar (optionId IS NULL) attributes single-valued too.';

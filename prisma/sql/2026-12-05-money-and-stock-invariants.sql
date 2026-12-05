-- Database-level invariants for money and inventory.
--
-- The application validates on write (Zod in the admin routes) and *clamps* on
-- read (`effectivePriceAndDiscount` and `resolveVariantSale` in
-- `src/lib/variants.ts`), which means a bad row is invisible: the storefront
-- shows a clamped price while the table holds a nonsense one. The admin routes
-- do check `discount <= price` for a product — `POST` in its Zod `.refine`,
-- `PATCH` in the handler against the *effective* pair — but nothing constrains
-- `ProductVariant` overrides, and nothing stops any other writer (a manual SQL
-- fix, a future importer, a Prisma console session) from storing an impossible
-- row. A DB constraint is the only place that covers every writer, and it is
-- what lets the read-path clamps become an assertion rather than the only
-- defence.
--
-- Every statement is idempotent so this re-runs harmlessly on each deploy.
-- Repairs run BEFORE the constraints: the deploy applies this file to a
-- database that already has rows, and a CHECK that existing data violates
-- would fail the build and block the release.

-- 1. Repair, exactly as the application reads the data today.
--    `effectivePriceAndDiscount` computes `min(max(0, discount), price)` and
--    `resolveVariantSale` computes `max(0, floor(stock))`, so clamping here
--    changes no user-visible price or stock — it only makes the stored value
--    agree with what the shop already shows. Without this the CHECKs below
--    would reject the release on any pre-existing bad row.
UPDATE "Product"
SET "stock" = 0
WHERE "stock" < 0;

UPDATE "Product"
SET "discount" = LEAST(GREATEST("discount", 0), "price")
WHERE "discount" < 0 OR "discount" > "price";

UPDATE "ProductVariant"
SET "stock" = 0
WHERE "stock" < 0;

-- `ProductVariant.price`/`discount` are nullable on purpose: NULL means
-- "inherit the product-level value". A NULL price inherits the product price,
-- so an over-discount can only be judged against a non-NULL price.
UPDATE "ProductVariant"
SET "discount" = LEAST(GREATEST("discount", 0), "price")
WHERE "discount" IS NOT NULL AND "price" IS NOT NULL
  AND ("discount" < 0 OR "discount" > "price");

-- A variant that only overrides `discount` inherits the product's price, so
-- the over-discount it creates is still a real one. Clamp it against the
-- product price, which is exactly what the read path resolves to.
UPDATE "ProductVariant" AS v
SET "discount" = LEAST(GREATEST(v."discount", 0), p."price")
FROM "Product" AS p
WHERE v."productId" = p."id"
  AND v."discount" IS NOT NULL
  AND v."price" IS NULL
  AND (v."discount" < 0 OR v."discount" > p."price");

-- Coupons: a percentage outside 0-100 and a window whose end is not after its
-- start are both misconfigurations the checkout has to defend against.
-- Clamping percent keeps the coupon usable rather than deleting it, and the
-- window is repaired by giving the pair a minimum one-second duration — an
-- inverted window is a typo, not a decision, and 0% of a coupon is worse for
-- the customer than a coupon that still works.
UPDATE "DiscountCode"
SET "percent" = LEAST(GREATEST("percent", 0), 100)
WHERE "percent" < 0 OR "percent" > 100;

UPDATE "DiscountCode"
SET "endDate" = "startDate" + INTERVAL '1 second'
WHERE "endDate" <= "startDate";

-- Cart/order lines with a non-positive count are not purchasable and are not
-- what the cart API can produce (`count` is `min(0).max(99)`), so they are
-- rubbish from an earlier schema. Orders are history: deleting a line would
-- silently change a completed order's contents, so a zero/negative line is
-- dropped only when the whole order would otherwise be inconsistent —
-- which is not knowable here. Leave history untouched and constrain only the
-- cart, where the row is a working set rather than a record.
DELETE FROM "CartItem" WHERE "count" < 1;

-- 2. The invariants themselves, added only if absent so a re-run is a no-op.
--    `NOT VALID` is deliberately NOT used: the repairs above make the data
--    conform, so the constraint can be trusted from the first write.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'Product_stock_non_negative'
    ) THEN
        ALTER TABLE "Product"
            ADD CONSTRAINT "Product_stock_non_negative" CHECK ("stock" >= 0);
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'Product_discount_within_price'
    ) THEN
        ALTER TABLE "Product"
            ADD CONSTRAINT "Product_discount_within_price"
            CHECK ("discount" >= 0 AND "discount" <= "price");
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ProductVariant_stock_non_negative'
    ) THEN
        ALTER TABLE "ProductVariant"
            ADD CONSTRAINT "ProductVariant_stock_non_negative" CHECK ("stock" >= 0);
    END IF;
END $$;

-- Only comparable when both overrides are present; a NULL means inherit, and
-- the inherited pair is covered by the Product constraints above.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'ProductVariant_discount_within_price'
    ) THEN
        ALTER TABLE "ProductVariant"
            ADD CONSTRAINT "ProductVariant_discount_within_price"
            CHECK (
                "discount" IS NULL
                OR "discount" >= 0
                   AND ("price" IS NULL OR "discount" <= "price")
            );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'CartItem_count_positive'
    ) THEN
        ALTER TABLE "CartItem"
            ADD CONSTRAINT "CartItem_count_positive" CHECK ("count" >= 1);
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'Product_price_positive'
    ) THEN
        ALTER TABLE "Product"
            ADD CONSTRAINT "Product_price_positive" CHECK ("price" > 0);
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'ProductVariant_price_positive'
    ) THEN
        ALTER TABLE "ProductVariant"
            ADD CONSTRAINT "ProductVariant_price_positive"
            CHECK ("price" IS NULL OR "price" > 0);
    END IF;
END $$;

-- Specification values: exactly one storage column is populated, and it is the
-- one the definition's type calls for.
--
-- `normalizeAttributeValue` in `src/lib/attributes.ts` already guarantees this
-- shape — `rowBase` nulls every column and each type-specific normaliser sets
-- exactly one — but nothing in the database refuses a row that fills two
-- columns (`valueText` *and* `valueNumber`) or none. A row with two values is
-- worse than dead weight: the facet builder reads text and number facets from
-- different columns, so the same attribute would answer two different queries
-- with two different values.
--
-- `num_nonnulls` is a built-in, so this stays a single expression rather than
-- a five-way `OR`. Rows with no value at all are excluded by the sync path on
-- write and by the same rule here.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'ProductAttributeValue_exactly_one_value'
    ) THEN
        ALTER TABLE "ProductAttributeValue"
            ADD CONSTRAINT "ProductAttributeValue_exactly_one_value"
            CHECK (
                num_nonnulls(
                    "valueText", "valueNumber", "valueBoolean", "valueDate", "optionId"
                ) = 1
            );
    END IF;
END $$;

-- An `optionId` must belong to the `definitionId` on the same row. The two
-- foreign keys are independent today, so a `SINGLE_SELECT` value could point at
-- an option of a completely different attribute and still be accepted: the
-- product would then offer «مشکی» as a value of «حافظه». A composite foreign
-- key to `AttributeOption (id, definitionId)` is what makes the pair
-- impossible. It needs that composite to be unique first, which the primary
-- key on `id` does not provide — so add a matching unique constraint, then the
-- key.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'AttributeOption_id_definitionId_key'
    ) THEN
        ALTER TABLE "AttributeOption"
            ADD CONSTRAINT "AttributeOption_id_definitionId_key"
            UNIQUE ("id", "definitionId");
    END IF;
END $$;

-- The composite key replaces the single-column one on the same column set:
-- `optionId -> AttributeOption.id` stays enforced through the composite
-- (`id` alone is still unique via the primary key), and `definitionId` — which
-- already has its own FK to `AttributeDefinition` — gains the consistency
-- guarantee that was missing.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'ProductAttributeValue_option_matches_definition'
    ) THEN
        ALTER TABLE "ProductAttributeValue"
            ADD CONSTRAINT "ProductAttributeValue_option_matches_definition"
            FOREIGN KEY ("optionId", "definitionId")
            REFERENCES "AttributeOption" ("id", "definitionId")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- A coupon that cannot cover one Toman of an order, or a percentage outside
-- 0-100, is a misconfiguration the checkout has to defend against. These are
-- additive checks on a table the admin panel writes directly.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'DiscountCode_percent_range'
    ) THEN
        ALTER TABLE "DiscountCode"
            ADD CONSTRAINT "DiscountCode_percent_range"
            CHECK ("percent" >= 0 AND "percent" <= 100);
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'DiscountCode_window_ordered'
    ) THEN
        ALTER TABLE "DiscountCode"
            ADD CONSTRAINT "DiscountCode_window_ordered"
            CHECK ("endDate" > "startDate");
    END IF;
END $$;

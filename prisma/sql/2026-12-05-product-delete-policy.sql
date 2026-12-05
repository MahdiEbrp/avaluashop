-- Make "delete a product" mean one thing.
--
-- The delete policy was decided in application code by counting four kinds of
-- reference together and archiving if any existed. That conflated two different
-- things, and the difference is the whole point:
--
--   * `OrderItem` and `ProductReview` are **history**. An order line is the only
--     place a sale's price snapshot exists, and a review belongs to the user who
--     wrote it. Deleting the product would destroy or orphan them, so those
--     references must keep the product on the store, archived. Both are already
--     RESTRICT, which is correct and unchanged here.
--   * `CartItem` and `Wishlist` are **intent**. Nobody bought anything; a
--     shopper put an item in a basket or starred it. When the product is gone
--     those rows are meaningless, and keeping them is what made an abandoned
--     cart able to pin a product forever — an operator asking to delete got an
--     archive nobody asked for, and the product kept a live-looking row in the
--     catalogue.
--
-- This migration fixes the storage half of that: `CartItem.productId` becomes
-- `ON DELETE CASCADE` so a cart line cannot outlive its product. The wishlist is
-- an implicit many-to-many join, so it is handled in the route.
--
-- Why the constraint is dropped and rebuilt rather than altered: PostgreSQL has
-- no `ALTER CONSTRAINT ... ON DELETE`. The rule is matched by name and dropped
-- before it is recreated, so the statement is idempotent either way.
--
-- Safe with no data repair needed: loosening a foreign key never fails on
-- existing rows. A cart line whose product no longer exists cannot currently be
-- written (the API resolves the product first), so there is nothing to clean up.

DO $$
DECLARE
    fk_name text;
BEGIN
    /* Discover the constraint instead of assuming Prisma's default name: a
       database created by `db push` and one created by these migrations can
       name the same rule differently, and a hard-coded drop would silently do
       nothing on the other one. */
    SELECT con.conname
      INTO fk_name
      FROM pg_constraint con
      JOIN pg_class rel ON rel.oid = con.conrelid
      JOIN pg_attribute att
        ON att.attrelid = con.conrelid AND att.attnum = con.conkey[1]
     WHERE rel.relname = 'CartItem'
       AND con.contype = 'f'
       AND att.attname = 'productId'
       AND pg_get_constraintdef(con.oid) NOT LIKE '%ON DELETE CASCADE%'
     LIMIT 1;

    IF fk_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE "CartItem" DROP CONSTRAINT %I', fk_name);
    END IF;

    IF NOT EXISTS (
        SELECT 1
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid = con.conrelid
          JOIN pg_attribute att
            ON att.attrelid = con.conrelid AND att.attnum = con.conkey[1]
         WHERE rel.relname = 'CartItem'
           AND con.contype = 'f'
           AND att.attname = 'productId'
           AND pg_get_constraintdef(con.oid) LIKE '%ON DELETE CASCADE%'
    ) THEN
        ALTER TABLE "CartItem"
            ADD CONSTRAINT "CartItem_productId_fkey"
            FOREIGN KEY ("productId") REFERENCES "Product"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

COMMENT ON CONSTRAINT "CartItem_productId_fkey" ON "CartItem" IS
    'A cart line is intent, not history: it is meaningless without its product and cascades with it.';

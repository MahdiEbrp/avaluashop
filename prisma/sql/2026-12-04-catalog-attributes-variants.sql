-- Additive, idempotent migration for the catalog attribute/variant core
-- (product specifications, buyable variants, variant-aware cart/order lines)
-- introduced with the variant & attribute experience. Applied automatically
-- by `vercel-build` (scripts/vercel-build.sh) before every production build
-- on Vercel. Safe to run repeatedly: CREATE TABLE IF NOT EXISTS, ADD COLUMN
-- IF NOT EXISTS and drop-then-add constraints make this a no-op once
-- applied. Hand-written from the `prisma/schema.prisma` diff
-- (c964124..bdc7d26) — the schema file remains the single source of truth.

-- 1. Enum types. CREATE TYPE has no IF NOT EXISTS, so each lives in a DO
-- block that swallows the duplicate_object error (SQLSTATE 42710). The
-- statement splitter (scripts/split-sql.mjs) is dollar-quote aware, so the
-- internal semicolons survive.
DO $$ BEGIN
    CREATE TYPE "ProductStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
    CREATE TYPE "AttributeType" AS ENUM ('TEXT', 'NUMBER', 'BOOLEAN', 'SINGLE_SELECT', 'MULTI_SELECT', 'COLOR', 'DATE');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- 2. Product.status: publication-state gate. Existing rows are backfilled
-- with the schema default (PUBLISHED) so the storefront keeps listing
-- exactly the products it listed before this migration.
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "status" "ProductStatus" NOT NULL DEFAULT 'PUBLISHED';
CREATE INDEX IF NOT EXISTS "Product_status_isAvailable_idx" ON "Product"("status", "isAvailable");

-- 3. Specification attributes: catalog-wide definitions, their predefined
-- options, category links and the per-product values. All relations cascade
-- so deleting a definition/option/product cleans up its rows, matching the
-- Prisma schema (`onDelete: Cascade`).
CREATE TABLE IF NOT EXISTS "AttributeDefinition" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "type" "AttributeType" NOT NULL,
  "unit" TEXT,
  "isFilterable" BOOLEAN NOT NULL DEFAULT false,
  "isRequired" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "showOnProductPage" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AttributeDefinition_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AttributeDefinition_key_key" UNIQUE ("key")
);
CREATE INDEX IF NOT EXISTS "AttributeDefinition_isActive_idx" ON "AttributeDefinition"("isActive");

CREATE TABLE IF NOT EXISTS "AttributeOption" (
  "id" TEXT NOT NULL,
  "definitionId" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "colorCode" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "AttributeOption_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AttributeOption_definitionId_value_key" UNIQUE ("definitionId", "value"),
  CONSTRAINT "AttributeOption_definitionId_fkey" FOREIGN KEY ("definitionId") REFERENCES "AttributeDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "AttributeOption_definitionId_sortOrder_idx" ON "AttributeOption"("definitionId", "sortOrder");

CREATE TABLE IF NOT EXISTS "CategoryAttribute" (
  "categoryId" TEXT NOT NULL,
  "attributeId" TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isRequired" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "CategoryAttribute_pkey" PRIMARY KEY ("categoryId", "attributeId"),
  CONSTRAINT "CategoryAttribute_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CategoryAttribute_attributeId_fkey" FOREIGN KEY ("attributeId") REFERENCES "AttributeDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "CategoryAttribute_attributeId_idx" ON "CategoryAttribute"("attributeId");

CREATE TABLE IF NOT EXISTS "ProductAttributeValue" (
  "id" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "definitionId" TEXT NOT NULL,
  "valueText" TEXT,
  "valueNumber" DOUBLE PRECISION,
  "valueBoolean" BOOLEAN,
  "valueDate" TIMESTAMP(3),
  "optionId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT "ProductAttributeValue_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProductAttributeValue_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ProductAttributeValue_definitionId_fkey" FOREIGN KEY ("definitionId") REFERENCES "AttributeDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ProductAttributeValue_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "AttributeOption"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "ProductAttributeValue_productId_idx" ON "ProductAttributeValue"("productId");
CREATE INDEX IF NOT EXISTS "ProductAttributeValue_definitionId_optionId_idx" ON "ProductAttributeValue"("definitionId", "optionId");

-- 4. Buyable variants: option axes (ProductOption), their values
-- (ProductOptionValue), the combinations (ProductVariant) and the join rows
-- (VariantOptionValue). `ProductVariant.price/discount` stay nullable —
-- null means "inherit the product-level value" (src/lib/variants.ts).
CREATE TABLE IF NOT EXISTS "ProductOption" (
  "id" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "ProductOption_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProductOption_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "ProductOption_productId_sortOrder_idx" ON "ProductOption"("productId", "sortOrder");

CREATE TABLE IF NOT EXISTS "ProductOptionValue" (
  "id" TEXT NOT NULL,
  "optionId" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "colorCode" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "ProductOptionValue_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProductOptionValue_optionId_value_key" UNIQUE ("optionId", "value"),
  CONSTRAINT "ProductOptionValue_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "ProductOption"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "ProductOptionValue_optionId_sortOrder_idx" ON "ProductOptionValue"("optionId", "sortOrder");

CREATE TABLE IF NOT EXISTS "ProductVariant" (
  "id" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "sku" TEXT,
  "price" INTEGER,
  "discount" INTEGER,
  "stock" INTEGER NOT NULL DEFAULT 0,
  "image" TEXT,
  "isAvailable" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ProductVariant_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProductVariant_sku_key" UNIQUE ("sku"),
  CONSTRAINT "ProductVariant_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "ProductVariant_productId_sortOrder_idx" ON "ProductVariant"("productId", "sortOrder");

CREATE TABLE IF NOT EXISTS "VariantOptionValue" (
  "variantId" TEXT NOT NULL,
  "optionValueId" TEXT NOT NULL,
  CONSTRAINT "VariantOptionValue_pkey" PRIMARY KEY ("variantId", "optionValueId"),
  CONSTRAINT "VariantOptionValue_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "VariantOptionValue_optionValueId_fkey" FOREIGN KEY ("optionValueId") REFERENCES "ProductOptionValue"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "VariantOptionValue_optionValueId_idx" ON "VariantOptionValue"("optionValueId");

-- 5. CartItem: surrogate `id` plus the variant link. Neither column existed
-- before, existing rows are backfilled (gen_random_uuid is built into
-- PostgreSQL 13+) before NOT NULL and the primary key are enforced, and the
-- line identity grows to (cartId, productId, variantId). NULL variantIds
-- stay distinct per PostgreSQL default semantics — duplicate default-variant
-- lines are merged by the cart API in application code (see schema comment).
-- The FK is SET NULL so deleting a variant never deletes a shopper's line.
ALTER TABLE "CartItem" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "CartItem" ADD COLUMN IF NOT EXISTS "variantId" TEXT;
UPDATE "CartItem" SET "id" = gen_random_uuid()::text WHERE "id" IS NULL;
ALTER TABLE "CartItem" ALTER COLUMN "id" SET NOT NULL;
ALTER TABLE "CartItem" DROP CONSTRAINT IF EXISTS "CartItem_pkey";
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_pkey" PRIMARY KEY ("id");
-- Drop in both forms: the old line identity may exist as a named UNIQUE
-- constraint or as a bare unique index (DROP INDEX refuses indexes backing
-- constraints, so the constraint form must go first).
ALTER TABLE "CartItem" DROP CONSTRAINT IF EXISTS "UniqueCartItem";
DROP INDEX IF EXISTS "UniqueCartItem";
ALTER TABLE "CartItem" ADD CONSTRAINT "UniqueCartItem" UNIQUE ("cartId", "productId", "variantId");
ALTER TABLE "CartItem" DROP CONSTRAINT IF EXISTS "CartItem_variantId_fkey";
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 6. OrderItem: surrogate `id` plus a plain (deliberately NOT a foreign key)
-- variant snapshot, so deleting a variant or option value later can never
-- rewrite or break historical orders. The line identity grows to
-- (orderId, productId, variantId) with the same NULL-distinct semantics.
ALTER TABLE "OrderItem" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "OrderItem" ADD COLUMN IF NOT EXISTS "variantId" TEXT;
ALTER TABLE "OrderItem" ADD COLUMN IF NOT EXISTS "variantTitle" TEXT;
UPDATE "OrderItem" SET "id" = gen_random_uuid()::text WHERE "id" IS NULL;
ALTER TABLE "OrderItem" ALTER COLUMN "id" SET NOT NULL;
ALTER TABLE "OrderItem" DROP CONSTRAINT IF EXISTS "OrderItem_pkey";
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_pkey" PRIMARY KEY ("id");
-- See the CartItem note: constraint form first, bare-index form second.
ALTER TABLE "OrderItem" DROP CONSTRAINT IF EXISTS "UniqueOrderItem";
DROP INDEX IF EXISTS "UniqueOrderItem";
ALTER TABLE "OrderItem" ADD CONSTRAINT "UniqueOrderItem" UNIQUE ("orderId", "productId", "variantId");

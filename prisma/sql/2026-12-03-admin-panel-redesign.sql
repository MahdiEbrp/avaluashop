-- Additive, idempotent migration applied automatically by `vercel-build`
-- (scripts/vercel-build.sh) before every production build on Vercel.
-- Safe to run repeatedly: IF NOT EXISTS and DROP IF EXISTS make this a no-op
-- once applied.

-- Category: self-referencing hierarchy plus presentation fields.
ALTER TABLE "Category" ADD COLUMN IF NOT EXISTS "image" TEXT;
ALTER TABLE "Category" ADD COLUMN IF NOT EXISTS "parentId" TEXT;
ALTER TABLE "Category" ADD COLUMN IF NOT EXISTS "sortOrder" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Category" ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;
CREATE INDEX IF NOT EXISTS "Category_parentId_sortOrder_idx" ON "Category"("parentId", "sortOrder");
-- Postgres has no ADD CONSTRAINT IF NOT EXISTS, so drop then re-add keeps the build idempotent.
ALTER TABLE "Category" DROP CONSTRAINT IF EXISTS "Category_parentId_fkey";
ALTER TABLE "Category" ADD CONSTRAINT "Category_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Banner: responsive image, link target, visibility and ordering.
ALTER TABLE "Banner" ADD COLUMN IF NOT EXISTS "mobileImage" TEXT;
ALTER TABLE "Banner" ADD COLUMN IF NOT EXISTS "linkUrl" TEXT;
ALTER TABLE "Banner" ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Banner" ADD COLUMN IF NOT EXISTS "sortOrder" INTEGER NOT NULL DEFAULT 0;

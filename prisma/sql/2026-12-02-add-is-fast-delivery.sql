-- Additive, idempotent migration applied automatically by `vercel-build`
-- (scripts/vercel-build.sh) before every production build on Vercel.
-- Safe to run repeatedly: IF NOT EXISTS makes this a no-op once applied.
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "isFastDelivery" BOOLEAN NOT NULL DEFAULT false;

-- Additive schema required by the owner password-reset feature.
-- Apply manually with the schema owner, after reviewing the diff and taking a
-- backup as described in docs/release-runbook.md, before deploying the app.
-- Tokens are stored only as SHA-256 digests; PostgreSQL permits multiple NULLs.
ALTER TABLE "Owner" ADD COLUMN IF NOT EXISTS "passwordResetHash" TEXT;
ALTER TABLE "Owner" ADD COLUMN IF NOT EXISTS "passwordResetExpiresAt" TIMESTAMP(3);
CREATE UNIQUE INDEX IF NOT EXISTS "Owner_passwordResetHash_key" ON "Owner"("passwordResetHash");

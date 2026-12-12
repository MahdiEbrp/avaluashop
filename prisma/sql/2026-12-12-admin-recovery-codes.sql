-- One-time recovery codes for administrators, so a locked-out operator has a way
-- back in that does not need a mailbox.
--
-- Why a migration and not only a `db push`: the code in `src/lib/recovery-codes`
-- reads and writes `recoveryCodeHashes` on every password change and every
-- sign-in attempt, so the column has to exist before the deploy that ships it.
-- `db push` is not the release path here (see docs/migration-adoption.md), and
-- the schema file alone is a claim about what someone once ran.
--
-- Additive and idempotent, like every other file in this directory: the build
-- applies the whole set on every deploy.
ALTER TABLE "User"
   ADD COLUMN IF NOT EXISTS "recoveryCodeHashes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "User"
   ADD COLUMN IF NOT EXISTS "recoveryCodesCreatedAt" TIMESTAMP(3);

COMMENT ON COLUMN "User"."recoveryCodeHashes" IS
   'SHA-256 hex digests of unused one-time recovery codes. Empty = none issued or all used.';

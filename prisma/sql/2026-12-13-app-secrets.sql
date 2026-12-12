-- A key manager for secrets an operator would otherwise paste into `.env`:
-- SMTP passwords, gateway keys, API tokens. Values are sealed by
-- `src/lib/settings-crypto` with `APP_SETTINGS_ENCRYPTION_KEY`, bound to this
-- table and column, so the ciphertext is useless anywhere else.
--
-- Additive and idempotent, like every other file in this directory: the build
-- applies the whole set on every deploy, and a re-run must change nothing.
CREATE TABLE IF NOT EXISTS "AppSecret" (
   "id"             TEXT         NOT NULL,
   "key"            TEXT         NOT NULL,
   "label"          TEXT,
   "group"          TEXT         NOT NULL DEFAULT 'general',
   "valueEncrypted" TEXT         NOT NULL,
   "valueUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
   "isActive"       BOOLEAN      NOT NULL DEFAULT true,
   "updatedBy"      TEXT,
   "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
   "updatedAt"      TIMESTAMP(3) NOT NULL,

   CONSTRAINT "AppSecret_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AppSecret_key_key" ON "AppSecret" ("key");
CREATE INDEX IF NOT EXISTS "AppSecret_group_idx" ON "AppSecret" ("group");

COMMENT ON COLUMN "AppSecret"."valueEncrypted" IS
   'AES-256-GCM ciphertext (v2, purpose-bound). Never returned by any read API.';
COMMENT ON COLUMN "AppSecret"."key" IS
   'Stable lookup name used by server code, e.g. tabapay-merchant-key.';

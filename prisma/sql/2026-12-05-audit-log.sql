-- The audit trail table.
--
-- Hand-written rather than derived from `db push` because `prisma/sql/` is the
-- only schema path that reaches production automatically (see AGENTS.md), and
-- `prisma/schema.prisma` carries the same `AuditLog` model as its source of
-- truth. Idempotent: `CREATE TABLE IF NOT EXISTS` plus guarded indexes.
--
-- Why a table and not application logs: the requirement is that a write and its
-- record commit together. Only a row in the same database, in the same
-- transaction, gives that — a log line written after the fact can be lost, and
-- a trail with holes is worse than no trail because it looks complete.

CREATE TABLE IF NOT EXISTS "AuditLog" (
  "id"         TEXT NOT NULL,
  "actorId"    TEXT NOT NULL,
  "actorRole"  TEXT NOT NULL,
  "action"     TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId"   TEXT NOT NULL,
  "changes"    JSONB,
  "metadata"   JSONB,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- The three read patterns the admin UI and any investigation use.
CREATE INDEX IF NOT EXISTS "AuditLog_entityType_entityId_createdAt_idx"
    ON "AuditLog" ("entityType", "entityId", "createdAt");
CREATE INDEX IF NOT EXISTS "AuditLog_actorId_createdAt_idx"
    ON "AuditLog" ("actorId", "createdAt");
CREATE INDEX IF NOT EXISTS "AuditLog_action_createdAt_idx"
    ON "AuditLog" ("action", "createdAt");

-- A trail entry with no actor, no action or no subject is not an audit record;
-- refuse it at the storage layer so a bug in one write path cannot produce a
-- row that looks like history but identifies nothing.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'AuditLog_identified'
    ) THEN
        ALTER TABLE "AuditLog"
            ADD CONSTRAINT "AuditLog_identified"
            CHECK (
                length("actorId") > 0
                AND length("action") > 0
                AND length("entityType") > 0
                AND length("entityId") > 0
            );
    END IF;
END $$;

-- The trail is append-only. An UPDATE or DELETE here is either a bug or an
-- attempt to cover tracks, and both should fail loudly rather than quietly
-- succeed. A retention job, if one is ever needed, must drop whole partitions
-- or use a privileged session — there is no application path that rewrites
-- history.
CREATE OR REPLACE FUNCTION "audit_log_append_only"() RETURNS trigger AS $fn$
BEGIN
    RAISE EXCEPTION
        'AuditLog is append-only: % is not permitted', TG_OP;
END;
$fn$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "AuditLog_append_only" ON "AuditLog";
CREATE TRIGGER "AuditLog_append_only"
    BEFORE UPDATE OR DELETE ON "AuditLog"
    FOR EACH ROW EXECUTE FUNCTION "audit_log_append_only"();

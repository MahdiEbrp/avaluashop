-- Move every administrator from "Owner" into "User", then drop "Owner".
--
-- Why the merge: "Owner" and "User" hold the same kind of person — a name, an
-- email, a phone, an OTP challenge — and nothing keeps one address from
-- existing in both. That means one email can reach two independent login doors
-- through two rows that never compare themselves, and no test would notice.
-- After this file there is one identity per person.
--
-- Why the guard: scripts/vercel-build.sh applies every file in prisma/sql/ on
-- *every* deploy, and the migration ledger is audit-only by design (see
-- scripts/migration-ledger.mjs — it deliberately does not gate). A bare
-- DROP TABLE would therefore fail the second build with `relation "Owner"
-- does not exist`, and the deploy after that would never start. The block
-- below returns before touching the table when it is already gone.
--
-- Why DO $$: scripts/split-sql.mjs runs on `;` but keeps dollar-quoted blocks
-- intact, so this is one statement to the applier. The plain-statement form
-- would be split at the first internal semicolon.
--
-- Idempotent by guard, not by hope.

DO $$
DECLARE
   collisions integer;
BEGIN
   -- Already merged (or a fresh database that never had the table): nothing to do.
   IF to_regclass('public."Owner"') IS NULL THEN
      RETURN;
   END IF;

   -- "User".email and "User".phone are both UNIQUE, so a single shared address
   -- turns the INSERT below into a unique_violation halfway through. Refuse
   -- loudly and leave both tables untouched rather than move half the rows.
   -- Run `node scripts/audit/owner-user-collisions.mjs` first; it answers the
   -- same question on a copy, read-only, before this file ever runs.
   SELECT count(*) INTO collisions
   FROM "Owner" o
   JOIN "User" u ON lower(o.email) = lower(u.email) OR (o.phone IS NOT NULL AND o.phone = u.phone);

   IF collisions > 0 THEN
      RAISE EXCEPTION 'Owner/User collision on % row(s); merge aborted with no changes. Run scripts/audit/owner-user-collisions.mjs and resolve them first.', collisions;
   END IF;

   -- 1. Copy the administrators, keeping their ids. A new id would break every
   --    session-blocklist key (`sess:revoked:sub:admin:<id>`), every
   --    AuditLog.actorId written so far, and InstallationState.primaryOwnerId.
   INSERT INTO "User" (
      id, email, phone, name, avatar,
      "otpHash", "otpExpiresAt", "otpAttempts",
      "passwordHash", "passwordUpdatedAt", "passwordResetHash", "passwordResetExpiresAt",
      "isCustomer", "isActive", "isBanned",
      "createdAt", "updatedAt"
   )
   SELECT
      id, email, phone, name, avatar,
      "otpHash", "otpExpiresAt", "otpAttempts",
      "passwordHash", "passwordUpdatedAt", "passwordResetHash", "passwordResetExpiresAt",
      -- An administrator is not a storefront account. Leaving this true would
      -- hand every admin the customer OTP door as a side effect of the merge.
      false, true, false,
      "createdAt", "updatedAt"
   FROM "Owner";

   -- 2. Seed the roles the code's matrix knows about. `ON CONFLICT DO NOTHING`
   --    because a deployment may already have inserted a role by hand, and a
   --    conflict here must not abort the merge.
   INSERT INTO "Role" (id, "labelKey", rank, "isSystem") VALUES
      ('owner',   'adminRoles.owner',   100, true),
      ('admin',   'adminRoles.admin',    80, true),
      ('sales',   'adminRoles.sales',    60, true),
      ('catalog', 'adminRoles.catalog',  60, true),
      ('support', 'adminRoles.support',  40, true)
   ON CONFLICT (id) DO NOTHING;

   -- 3. Every migrated administrator becomes an owner. Not a guess at who was
   --    senior: until the panel could create administrators at all, every row
   --    here was created by the install wizard or a script, and each had full
   --    access before this migration. Preserving that is the only choice that
   --    does not silently strip someone's access on deploy day.
   INSERT INTO "UserRole" ("userId", "roleId")
   SELECT id, 'owner' FROM "Owner"
   ON CONFLICT DO NOTHING;

   -- 4. Point the installation record at the administrator it created, so the
   --    "primary owner" rule has something to read. Only when unset: a
   --    re-run must not overwrite a value an operator corrected.
   UPDATE "InstallationState"
   SET "primaryOwnerId" = (
      SELECT o.id FROM "Owner" o
      ORDER BY o."createdAt" ASC, o.id ASC
      LIMIT 1
   )
   WHERE id = 'default' AND "primaryOwnerId" IS NULL
     AND EXISTS (SELECT 1 FROM "Owner");

   -- 5. Only now. Everything above can be retried; this cannot.
   DROP TABLE "Owner";
END $$;

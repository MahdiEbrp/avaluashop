# Manual migrations

SQL here is **not** applied by `scripts/vercel-build.sh`. Files in
`prisma/sql/` are; these are not, on purpose.

## Why the split exists

`scripts/vercel-build.sh` applies every `prisma/sql/*.sql` on **every** deploy,
including a preview build of a half-finished branch, and the migration ledger is
audit-only — it records what ran, it does not gate it. That is the right shape
for an additive migration: re-running `CREATE INDEX IF NOT EXISTS` is free and
it repairs a database that missed one.

It is the wrong shape for a migration that destroys something. A `DROP TABLE`
that runs because someone opened a pull request is not a deployment, it is an
accident with a timestamp.

So a destructive change lives here, and an operator runs it.

## 2027-01-05-merge-owner-into-user.sql

Moves every administrator from `"Owner"` into `"User"`, seeds the five role
rows, grants `owner` to each migrated administrator, points
`InstallationState.primaryOwnerId` at the earliest one, and drops `"Owner"`.

### Before you run it

1. **Take a backup and test restoring it.** This file drops a table.
2. **Run the audit against the same database:**

   ```bash
   DATABASE_URL=... node scripts/audit/owner-user-collisions.mjs
   ```

   It exits `1` if any `Owner` shares an email or phone with a `User`. The
   migration refuses in that case too — but the audit tells you *which rows*
   before you are mid-deploy, and the migration only tells you how many.
   Resolve each collision by hand (usually: the `User` row is the same person
   and the `Owner` row should be folded into it).
3. **Confirm no foreign key points at `"Owner"`:**

   ```sql
   SELECT conname, confrelid::regclass FROM pg_constraint
   WHERE confrelid = '"Owner"'::regclass;
   ```

   Expected: no rows. `prisma/schema.prisma` has no relation to `Owner` — the
   query is a check that a hand-written index or a leftover from another branch
   has not added one.

4. **Deploy the code that no longer reads `Owner` first.** The migration is not
   the last step; it is the second-to-last. Removing the table before the
   build that queries `prisma.owner.*` is gone turns a working deploy into 500s.

### Running it

`apply-sql.mjs` takes paths directly, so the same splitter and the same ledger
are used — this is not a different code path, only a different directory:

```bash
DATABASE_URL=... node scripts/apply-sql.mjs prisma/manual/2027-01-05-merge-owner-into-user.sql
```

Re-running is a no-op: the block returns at `to_regclass` before touching
anything. That is tested, not hoped for —
`tests/unit/scripts/merge-owner-migration.test.ts` runs it twice against a real
PostgreSQL and asserts the second run changes nothing.

### After

- Every administrator has to sign in again: session-blocklist keys are
  `sess:revoked:sub:admin:<id>`, and ids are preserved, but the tokens issued
  before the deploy carry `role: admin` against a row that is now a `User`. The
  proxy still verifies them — the id and role claim are unchanged — so this is
  a note for the incident review, not an outage.
- `InstallationState.primaryOwnerId` is set for the first time. It is what makes
  "the last owner cannot be removed" enforceable.
- The audit trail is intact: `AuditLog.actorId` was always the `Owner` id, and
  that id is the `User` id now.

### Rolling back

There is no down migration, because the up migration is the thing that makes
the two tables one identity. Restoring is restoring the backup taken in step 1.

# Adopting Prisma migration history

The repository has not yet adopted Prisma Migrate. Production currently uses the
existing release runbook and the three idempotent SQL files invoked by
`scripts/vercel-build.sh`; the owner password-reset SQL is an operator step.
The splitter used by that script (`scripts/split-sql.mjs`) is dollar-quote
aware, so `DO $$ ... $$` blocks with internal semicolons are single
statements.
Do not enable `migrate deploy` or remove those steps until the baseline below
has been generated, reviewed, tested, and marked on **each** existing database.
`migrate resolve` records history; it does not apply schema changes.

## Preparation (schema owner, not the application runtime role)

1. Back up each database and test restoration. Confirm that all three historical
   SQL changes have been applied and that the live schema matches the committed
   Prisma schema. Investigate and resolve all drift rather than marking a
   mismatched database as baselined. Preserve any intentional database objects
   that Prisma does not model (grants, extensions, triggers and custom indexes).
2. With the Prisma 7 schema engine available, generate and review a baseline:

   ```bash
   mkdir -p prisma/migrations/0_baseline
   npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script > prisma/migrations/0_baseline/migration.sql
   ```

   Review the SQL and add any necessary non-Prisma objects. Commit the resulting
   baseline and migration lock file after testing it on an empty throwaway DB.
3. Compare each existing database with the schema using a reviewed
   `prisma migrate diff` invocation appropriate for Prisma 7; do not resolve a
   baseline over unapplied SQL or unexplained drift. Test on a restored copy.
4. Only for a matching **existing** database, set `DATABASE_URL` to its direct
   schema-owner connection and run:

   ```bash
   npx prisma migrate resolve --applied 0_baseline
   npx prisma migrate status
   ```

   For a **new empty** database do not resolve the baseline: apply it with
   `npx prisma migrate deploy` instead. Verify tables, constraints, grants,
   installation and application behaviour on both paths.
5. After every target has been baselined and staging has passed, switch release
   automation to `prisma migrate deploy` using a schema-owner connection, not
   the DML-only runtime role. Ensure no old build can run the old SQL concurrently.
   Record the cutover and rollback procedure, and stop applying the historical
   SQL separately. Future reviewed migrations must be generated and committed.

## Why this matters, concretely

Because there is no baseline, a `@@unique` in `schema.prisma` is a **claim about
what someone once ran**, not evidence about any deployed database. That gap had
a real consequence and it is worth reading before adding another constraint to
the schema file:

`Order` declares `@@unique([userId, idempotencyKey])`, and the checkout route is
built on it — it serves a retry from the existing order and reconciles two
concurrent requests by catching `P2002`. No file in `prisma/sql/` ever created
that index. If the live database came from a `db push` done *before* the
declaration, the index may not exist, and nothing in the repository would say
so. If it is missing, the failure is silent in the direction that costs money:
two concurrent checkouts with one key both commit, both reserve inventory, both
consume the discount code, and the `P2002` handler never runs because there is
nothing to violate.

`2026-12-05-order-idempotency-uniqueness.sql` closes that specific hole, but the
shape of it will recur. The rule for the SQL in `prisma/sql/`: anything the
application's correctness depends on belongs there, not only in the schema file,
until the baseline exists and `migrate deploy` is the release path.

The baseline cannot be generated or verified in this environment: the Prisma
schema-engine download host is inaccessible, and there is no live database
available for comparison. This document is a plan, not a completed migration.

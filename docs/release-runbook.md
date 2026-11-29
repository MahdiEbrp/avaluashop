# Release runbook — schema, backup and rollback

The shop has no `prisma/migrations` folder: `prisma/schema.prisma` is the single source of truth and
`prisma db push` reconciles the database to it (see `AGENTS.md`). That is a deliberate, workable
choice for a database of this size — but `db push` can emit **destructive DDL** (`DROP COLUMN`,
type changes), so it must never run as part of an automated production deploy. This document is the
manual procedure that makes the strategy safe.

Anything below marked **operator** needs production credentials and a human decision; it is not
something CI should ever do.

---

## 0. Before you start

| Check                 | How                                                                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Two roles exist       | `DATABASE_URL` is the DML-only runtime role; `DIRECT_DATABASE_URL` is the schema owner. Confirm with `SELECT current_user` and `\du`. |
| You know the change   | Print the SQL `db push` would run (step 2). Never push a schema you have not read.                                                    |
| You have a backup     | Step 3 finishes with a verified, restorable dump.                                                                                     |
| You know the rollback | Step 6. A release without a tested rollback is not a release.                                                                         |

Destructive operations — dropped/renamed columns, narrowed types, new `NOT NULL` without a default —
need a **maintenance window**. Additive changes (new table, new nullable column, new index) can ship
during business hours.

## 1. Stage and diff

```bash
# Point at the staging database only.
export DATABASE_URL="$STAGING_DATABASE_URL"
export DIRECT_DATABASE_URL="$STAGING_DIRECT_DATABASE_URL"

npm run db:push            # apply to staging first, never production
npm run db:seed            # if staging needs fixtures
npm run build && npm run test:e2e
```

Run the app against staging and walk the checkout, payment callback and refund paths before touching
production.

## 2. See the SQL before it runs

```bash
# Diff the committed schema against the live database without applying it.
npx prisma migrate diff \
  --from-url "$PRODUCTION_DATABASE_URL" \
  --to-schema-datamodel prisma/schema.prisma \
  --script > /tmp/schema-diff.sql

cat /tmp/schema-diff.sql      # read it. Every line.
```

If the diff contains `DROP`, `ALTER COLUMN … TYPE`, or a `NOT NULL` addition without a default, it is
a destructive release: schedule the window, announce it, and follow step 4 with the app stopped.

## 3. Back up

```bash
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
pg_dump --format=custom --no-owner --no-acl \
  --dbname="$PRODUCTION_DIRECT_DATABASE_URL" \
  --file="avaluashop-$STAMP.dump"

# An unverified backup is a rumour. Restore it into a scratch database and count rows.
createdb avaluashop_restore_check
pg_restore --no-owner --no-acl --dbname=avaluashop_restore_check "avaluashop-$STAMP.dump"
psql --dbname=avaluashop_restore_check --command \
  "SELECT (SELECT count(*) FROM \"Order\") AS orders, (SELECT count(*) FROM \"User\") AS users;"
```

Compare those counts with production before proceeding. Keep the dump somewhere the deploy role
cannot delete it (object storage with retention, not the app server's disk).

## 4. Apply

```bash
psql --dbname="$PRODUCTION_DATABASE_URL" --command "SELECT pg_advisory_lock(7202401);"

# Data conversion for a type change, in the same transaction as the DDL where possible.
psql --dbname="$PRODUCTION_DATABASE_URL" --file=/tmp/schema-diff.sql

psql --dbname="$PRODUCTION_DATABASE_URL" --command "SELECT pg_advisory_unlock(7202401);"
```

The advisory lock stops two operators (or an operator and a stray script) from pushing at once.

Only `DIRECT_DATABASE_URL` may run DDL. The runtime role must stay DML-only: a compromised app server
must not be able to drop a table.

## 5. Verify

```bash
npx prisma migrate diff \
  --from-url "$PRODUCTION_DATABASE_URL" \
  --to-schema-datamodel prisma/schema.prisma \
  --script        # must print an empty script: no drift

curl -fsS "https://<domain>/api/health"   # must answer 200
```

Then: log in, open a product, add to cart, complete a **sandbox** payment, confirm the order shows as
paid, request a refund, and confirm the admin panel can decide it. A schema release that breaks
checkout is a failed release even if the diff was empty.

Watch the log drain for 15 minutes for `notification_failed`, `reconcile_failed` and 5xx spikes.

## 6. Roll back

The code rolls back instantly (redeploy the previous deployment). The **schema usually does not** —
plan the data side first, because a `db push` rollback can drop rows written after the release.

```bash
# Fastest safe rollback for an additive release: revert the code, leave the schema
# (extra nullable columns are harmless to the previous version).
git revert --no-edit <release-commit> && git push
```

For a destructive release, restore from the step 3 dump:

```bash
createdb avaluashop_rollback
pg_restore --no-owner --no-acl --dbname=avaluashop_rollback "avaluashop-$STAMP.dump"
# Point DATABASE_URL at the restored database, verify, then swap names — never
# restore over the live database while the app is running.
```

Rehearse this quarterly against a copy of production. A restore procedure that has never been run is
not a rollback plan.

## 7. After the release

- Record the release in the team log: schema diff, backup filename, who ran what, verification result.
- If the diff was empty, say so — that is a useful fact.
- Delete staging databases created for the test; keep the production dump per the retention policy.

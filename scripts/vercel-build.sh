#!/usr/bin/env bash
# Vercel-only build entrypoint. Declared as `vercel-build` in package.json,
# which Vercel prefers over `build`. Applies the additive, idempotent SQL in
# prisma/sql/ against the production DATABASE_URL before Next.js compiles, so
# the deploy never sees a stale schema. Local development keeps using
# `npm run build` (plain `next build`) unchanged.
#
# The file list is *discovered*, never spelled out here: an earlier version
# enumerated three migrations by name and silently skipped a fourth
# (2026-12-04-owner-password-reset.sql), so production ran code against columns
# the database never got. scripts/list-sql.mjs owns the ordering rule
# (YYYY-MM-DD-prefixed files, oldest first) and fails loudly on anything that
# does not follow it. `tests/unit/scripts/sql-migrations.test.ts` pins this
# contract.
set -euo pipefail

mapfile -t migrations < <(node scripts/list-sql.mjs)

if [ "${#migrations[@]}" -eq 0 ]; then
   echo "error: no SQL migrations discovered in prisma/sql/; refusing to build." >&2
   exit 1
fi

echo "applying ${#migrations[@]} SQL migration(s): ${migrations[*]}"
node scripts/apply-sql.mjs "${migrations[@]}"

exec npx next build

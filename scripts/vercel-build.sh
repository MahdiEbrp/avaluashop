#!/usr/bin/env bash
# Vercel-only build entrypoint. Declared as `vercel-build` in package.json,
# which Vercel prefers over `build`. Applies the additive, idempotent SQL in
# prisma/sql/ against the production DATABASE_URL before Next.js compiles, so
# the deploy never sees a stale schema. Local development keeps using
# `npm run build` (plain `next build`) unchanged.
set -euo pipefail

node scripts/apply-sql.mjs prisma/sql/2026-12-02-add-is-fast-delivery.sql prisma/sql/2026-12-03-admin-panel-redesign.sql prisma/sql/2026-12-04-catalog-attributes-variants.sql
exec npx next build

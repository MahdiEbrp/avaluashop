# AGENTS.md

Operating notes for AI agents working in this repository. Read this before editing;
`README.md` covers features and user-facing setup.

## What this is

**One** Next.js application serving two surfaces:

- storefront at `/` (Persian, RTL)
- admin panel at `/admin` (login at `/admin/login`)

There is a single `package.json` and one lockfile at the repository root. There are no
workspaces, no `-w` flags, and no per-package `node_modules`. Do not introduce a monorepo.

## Stack

| Concern    | Choice                                                          |
| ---------- | --------------------------------------------------------------- |
| Framework  | Next.js 16.4.6 (App Router, RSC, Turbopack)                     |
| UI runtime | React 19.3.1                                                    |
| Language   | TypeScript 6                                                    |
| Styling    | Tailwind CSS 4 via `@tailwindcss/postcss`, shadcn/ui (new-york) |
| Data       | Prisma 7 + `@prisma/adapter-pg` + PostgreSQL                    |
| Auth       | `jose` JWT in an httpOnly cookie, enforced in `src/proxy.ts`    |
| Validation | `zod`                                                           |

Node `>=20` is required (`engines` in `package.json`).

## Commands

```bash
npm install            # runs `prisma generate` on postinstall
npm run dev            # next dev on 0.0.0.0:3000
npm run build          # next build
npm run lint           # eslint . --max-warnings 0, cached  <- warnings fail the build
npm run typecheck      # tsc --noEmit
npm run format         # prettier over src/**/*.{ts,tsx,md,json}

npm run lint:changed src/lib/foo.ts      # lint just what you touched (same cache)
npm run lint:clean                       # wipe the cache and re-lint everything
npm run test:unit            # Vitest unit + component tests (hermetic, no DB)
npm run test:unit:coverage   # same, gated at 100% lines/branches/functions/statements
npm run typecheck:tests      # tsc over the tests project

npm test               # e2e then stress
npm run test:e2e       # node tests/e2e.mjs
npm run test:stress    # node tests/stress.mjs

npm run db:up          # disposable local PostgreSQL (scripts/dev-db.sh)
npm run db:down
npm run db:status
npm run db:push        # prisma db push
npm run db:reset       # prisma db push --force-reset
npm run db:studio
```

The database is managed **only** with `db:push`; there is intentionally no `prisma/migrations`
folder. Do not run `prisma migrate dev`/`deploy` and do not commit a migration — the schema in
`prisma/schema.prisma` is the single source of truth and `db:push` reconciles the database to it.

Because `db:push` can emit destructive DDL, it is **never** run against production as part of a
deploy. Follow `docs/release-runbook.md`: stage the schema change, diff it, back up, push during a
maintenance window, verify, and keep the documented restore path ready.

### `prisma/sql/` is the one exception, and it is a production write

`prisma/sql/*.sql` **is** committed and **does** run automatically — `scripts/vercel-build.sh` applies
the whole directory to the production database on every deploy, before `next build`. It exists for
the changes `db:push` cannot express (a partial index, a `NULLS NOT DISTINCT` key, a `CHECK`), and it
is the only place a hand-written constraint belongs.

Adding a file there is a production write that skips the manual runbook. So:

- name it `YYYY-MM-DD-<slug>.sql` — a name without a sortable date fails the build, by design, since
  the previous implementation skipped such files silently;
- make every statement idempotent (`IF NOT EXISTS`, `DROP … IF EXISTS`); the directory re-runs on
  every deploy;
- keep it additive and compatible with the **previous** release: it is applied while that release is
  still serving traffic;
- know that `prisma migrate diff` (the runbook's drift check) reads `schema.prisma` only, so a
  constraint that lives only in `prisma/sql/` reads as drift — say so in the PR rather than being
  surprised by it;
- `tests/unit/scripts/split-sql.test.ts` pins the statement splitter: single-quoted literals and
  dollar-quoted blocks survive a `;`, `E'…'` escape strings do not, and a block comment never
  contributes SQL. The dollar-quote check must stay **above** the quote and comment checks — an
  apostrophe inside a `DO` block once opened a literal that swallowed the rest of the file, and the
  migration "applied" as one statement. If you write a `/* */` comment, note that it may contain an
  apostrophe safely; if you write a `--` comment, it is stripped.
- **Run a new migration, do not just read it.** `tests/unit/scripts/sql-invariants.test.ts` executes
  the file against `@electric-sql/pglite` — real PostgreSQL compiled to WASM, already a
  `devDependency` — starting from deliberately dirty data. A `CHECK` that the existing rows violate
  fails the deploy, not the test, if nothing executes it: the first version of the invariants
  migration died on a coupon stored as `150%`, and only an actual run caught it. The same file
  asserts that repairs come before constraints, so a dirty database can still be released.

### A passing payment test may not be testing the database

The payment lifecycle helpers (`completePendingOrder`, `releasePendingOrder`) are
tested against a Prisma mock. Those tests assert which calls were issued and in
what order, which is the right shape for the branching — and it cannot catch the
failure that actually matters: a conditional update that matches **no row**
because the status moved underneath it, so a callback completes nothing and
still returns 200.

`tests/unit/scripts/payment-lifecycle-sql.test.ts` runs the same statements
against PGlite — inside `db.transaction`, because the real helpers run inside
`prisma.$transaction` and a guard whose `throw` does not roll back is not a
guard — and asserts the outcomes instead. The invariant it pins: **money and
stock move at most once per transition**, and the `WHERE status = ...`
predicate plus the transaction are what make concurrent callbacks safe.
Removing any of the three (either status predicate, or the transaction) fails a
test.

That file deliberately does not import the application code — PGlite is a
PostgreSQL, not a Prisma driver, and writing an adapter to bridge them would
mean the test exercises the adapter rather than the production path. The cost is
that the SQL is transcribed; the benefit is that a change to the guard breaks a
test.

When adding a payment path, this is the pair to keep: a mock test for the
branching, and a SQL test for the invariant.

### A digest on the error page is only useful if the log contains it

`error.tsx` shows the customer `error.digest`. That is a promise: _quote this and
support can find what happened._ The promise was empty — nothing in the app wrote
the digest anywhere, and errors in a route without a `try/catch`, and every failed
server render, produced no record of ours at all.

`src/instrumentation.ts` now implements `onRequestError`, which is how Next hands
a server error to the app before deciding the response. Every 5xx becomes one JSON
line (`lib/observability/errors.ts`):

```
{"event":"request_error","severity":"error","kind":"render","routePath":"/checkout","digest":"f00dbabe",…}
```

Three rules that the tests pin, and that a future change must not quietly undo:

1. **Never log the request headers.** `onRequestError` receives them raw —
   `cookie` holds the session token, `authorization` holds the bearer. A log drain
   is read by more people than the request was. Log the path, never `headers`.
2. **Never log the query string.** The payment callback carries the gateway token
   as `?token=…`. `safePath` keeps only what precedes the `?`.
3. **A 4xx is not an incident.** `getErrorResponse` used to `console.error` on
   everything, which made 82 routine rejections louder than the real failures.
   Only `status >= 500` is logged now.

If you add a route, `try/catch` is still the pattern. If you find one without it,
wrap it in `observeRouteHandler` rather than assuming the framework hook covers it.

### A `@@unique` in the schema is a claim, not a guarantee

There is no Prisma Migrate baseline, so production was built with `db push` and
`prisma/sql/` is the only thing that reliably applies to a live database. A
constraint that exists **only** in `schema.prisma` may never have reached
production — and `db push` against a database that already has rows will not
add constraints that the existing data might violate.

`Order.@@unique([userId, idempotencyKey])` was exactly that, and the checkout
route depends on it: `P2002` on this index is how two concurrent requests are
reconciled into one order. Without the index the handler never fires, both
checkouts commit, both reserve stock, both consume the discount code.

`2026-12-05-order-idempotency-uniqueness.sql` fixes that one. The rule going
forward: **if correctness depends on a constraint, it belongs in `prisma/sql/`,
not only in the schema file.** Add the repair first — `CREATE UNIQUE INDEX` on a
table that already holds duplicates throws, and `set -e` turns that into a
failed deploy.

### The publish gate asks about the product, not the request

`findPublishGateViolations(tx, productId, { resultingStatus, categoryIds })` answers one question:
_will a published product be missing a required attribute after this save?_

Two things make that different from the obvious implementation, and both were bugs:

- **It keys on the resulting status, not on `status` being present in the body.** The old gate ran
  `if (input.status === 'PUBLISHED')`, so `PATCH { attributeValues: [] }` on an already-published
  product cleared its required values and left it published — the request never said the word
  "PUBLISHED", so nothing checked. If you add a route that can change attribute values, it needs
  this gate for the same reason.
- **It runs after the relation writes**, so values set in the same request are already visible. Run
  before, and a request that both clears a value and re-publishes passes the gate while failing the
  rule.

`categoryIds` is what the product will be _linked to after_ the save. Judging a move between
categories by the old category's requirements is the third version of the same mistake: checking
the wrong thing at the right time.

A DRAFT is deliberately exempt — an incomplete draft is the normal state of work.

### Deleting a product: history blocks it, intent does not

One predicate decides it, `mustArchiveProduct` in `src/lib/product-lifecycle.ts`, and it takes only
`{ orders, reviews }` on purpose — the signature makes it impossible for a caller to pass a cart
count and reintroduce the bug it fixed.

- **History** (`OrderItem`, `ProductReview`) → the product is **archived** (`ARCHIVED`, stock 0).
  An order line is the only place a sale's price snapshot exists; a review belongs to the user who
  wrote it. Both foreign keys stay RESTRICT.
- **Intent** (`CartItem`, `Wishlist`) → the product is **deleted** and the intent rows go with it.
  `CartItem.productId` is `ON DELETE CASCADE` (`2026-12-05-product-delete-policy.sql`); the wishlist
  is an implicit m2m join and the route disconnects each holder.

Before this, all four were counted together, so one abandoned cart line in one shopper's basket
turned a delete into an archive — the product stayed on the store forever and the operator got a
result nobody asked for. When adding a new table that points at `Product`, decide which side it is
on and say so in the schema comment; do not add it to a total.

An archive deliberately leaves cart and wishlist rows alone: the product still exists, it is just
not for sale. A delete removes them, and records how many in `metadata.removedIntent` because the
counts disappear with the rows.

### One value per (product, attribute, option), and the key is `NULLS NOT DISTINCT`

`ProductAttributeValue` is unique on `(productId, definitionId, optionId)` with
`NULLS NOT DISTINCT` (`prisma/sql/2026-12-05-attribute-value-uniqueness.sql`). Both halves
matter, and getting either wrong is a silent data bug rather than an error:

- **`optionId` in the key, not `(productId, definitionId)` alone.** `MULTI_SELECT` legitimately
  stores one row per selected option, so a key without `optionId` would permit exactly one
  selected option — it would turn multi-select into single-select at the storage layer.
- **`NULLS NOT DISTINCT`, not a plain `UNIQUE`.** Every scalar type (TEXT, NUMBER, BOOLEAN,
  DATE) leaves `optionId` NULL, and PostgreSQL treats each NULL as distinct — a plain key would
  accept unlimited values for one attribute, with the last one winning on read.

Three layers enforce it, and a change should keep all three: the index (last line), the
normalizer (`DUPLICATE_OPTION_SELECTION` for a repeated option in one draft), and the sync
(`DUPLICATE_ATTRIBUTE_VALUE` for two drafts of one definition). The last two exist so the common
mistake is a 400 with a name instead of a 500 from the index. `tests/unit/scripts/attribute-value-uniqueness.test.ts`
executes the migration on PGlite and asserts the multi-select case still works.

### Every admin write that carries money or catalogue state leaves an audit row

`AuditLog` (`prisma/sql/2026-12-05-audit-log.sql`) records who changed what, from what to what,
for the operations in scope: product create/update/delete/archive, order status and tracking
changes, and refund decisions.

The rule that makes it trustworthy, and the one to preserve when adding a route:

- **`recordAudit(tx, entry)` takes a transaction client, never the top-level `prisma`.** The write
  joins the caller's transaction, so a failing insert rolls the change back. A trail that can fail
  independently is a trail with silent holes. If you add an audited route, open the transaction
  first and pass `tx` in — there is no post-response variant by design.
- **Write only the fields that actually changed** (`diffFields`) plus a `metadata` bag for context
  that is not a column (a refund note, a reason). Never the whole row: `updatedAt` always differs
  and would make every save look like an edit.
- **Never store a credential.** `recordAudit` blanks any field whose name matches
  `password|hash|token|secret|salt|otp|apiKey|privateKey|credential` at any depth. Zod already
  strips unknown keys on the routes, so this is the second layer, not the first.
- **The table is append-only.** A `BEFORE UPDATE OR DELETE` trigger raises; history cannot be
  rewritten through the ORM or by hand. There is no retention job — if one is ever needed it must
  drop whole partitions, not rows.
- `tests/unit/scripts/audit-log-sql.test.ts` proves the trigger, the identity `CHECK` and the
  idempotent re-apply against real PostgreSQL; `tests/unit/api/admin-audit-trail.test.ts` proves
  each route calls the writer inside its transaction and writes nothing when it changes nothing.

Always finish with `npm run lint && npm run typecheck`. Both are gated in CI; `lint` treats
every warning as an error.

`lint` is **type-aware**, so its cost is dominated by building the TypeScript program, not by
the rules. Two things keep that bearable, and both are load-bearing:

- **One program.** `tsconfig.lint.json` includes `src` *and* `tests`, and every lintable file
  points at it. Splitting them into a `projectService` program plus a second `project` built
  the same ~3,000 files twice, and the full run went from 3 minutes to half an hour.
- **The cache.** `.eslintcache` lives under `node_modules/.cache/eslint/`, keyed by file
  content and the config, so a warm full run is seconds and a cold one is minutes.

The e2e and stress suites expect a **running server and a PostgreSQL database**; they are not unit
tests. They are also not seeded — there is no seed script — but instead build their own fixtures
(the install wizard creates the first administrator on a fresh database, the admin API creates a
catalog product, and a real checkout creates the order). `test:unit` is different: Prisma,
`next/headers`, `next/navigation`, `next-intl` and the font
loader are replaced by doubles under `tests/stubs` and `tests/unit/support`.

Coverage is a hard gate: `npm run test:unit:coverage` fails below 100% on any metric. When you add a
branch, either test it or — only if it is provably unreachable — annotate it with a `v8 ignore`
comment plus a sentence explaining why. Never lower the thresholds.

## Configuration the app refuses to boot without

| Variable                      | Why                                                                  |
| ----------------------------- | -------------------------------------------------------------------- |
| `DATABASE_URL`                | DML-only runtime role (SELECT/INSERT/UPDATE/DELETE, never SUPERUSER) |
| `DIRECT_DATABASE_URL`         | Separate schema-owner role, used only by `db:push`                   |
| `JWT_SECRET_KEY`              | 32+ chars; signs session cookies                                     |
| `OTP_PEPPER`                  | 32+ chars; keys the HMAC of login codes — without it sign-in fails   |
| `APP_SETTINGS_ENCRYPTION_KEY` | Decrypts gateway credentials stored in the database                  |
| `CRON_SECRET`                 | 16+ chars; bearer token for `/api/internal/*`                        |
| `NEXT_PUBLIC_URL`             | Canonical origin for metadata, sitemap, emails and payment callbacks |

`UPSTASH_REDIS_REST_URL`/`_TOKEN` back the rate limiter and the session store (revocation + rotating
refresh tokens). They are required for any multi-instance deployment: without them a refresh token
minted by one instance is unknown to the next, so customers are logged out after an hour and a
logout only affects the instance that served it. A Redis-less production boot therefore logs a
`session_store_not_shared` warning and `/api/health` reports `sessionStore: "per-instance"` (alert on
it). `REQUIRE_REDIS_SESSION_STORE=true` turns that warning into a failed boot; `=false` accepts the
memory backend for a single-instance deployment. Keep `REQUIRE_REDIS_RATE_LIMIT=true` in production
as well.

`src/lib/site-url.ts` is the single source of truth for absolute URLs: `NEXT_PUBLIC_URL` wins, then
`APP_URL`, then `NEXT_PUBLIC_APP_URL`, then the deployment fallback. `SMS_API_KEY` (sms.ir) and
`MAIL_SMTP_*` enable the optional notification channels.

## Scheduling

Two schedulers run the pending-payment sweep, deliberately: `vercel.json` (`crons`, daily at
03:00 UTC — the Hobby plan rejects anything more frequent and fails the whole deployment, so keep
it daily there and move to `0 * * * *` only on Pro) and `.github/workflows/reconcile.yml` (hourly,
offset by 15 minutes, authenticated with `CRON_SECRET`).
GitHub disables scheduled workflows in a public repository after 60 days without a commit, so the
workflow alone would stop sweeping silently on a shop that simply keeps running. Running both is
safe: `reconcilePendingOrders` takes a Postgres advisory lock, every order transition is a
compare-and-set, and the loser reports `skippedForConcurrentRun:true` and does nothing. Do not make
the sweep depend on being the only scheduler.

The workflow runs on GitHub, so it reads **GitHub repository secrets**, not Vercel environment
variables: `CRON_SECRET` and `APP_URL` must exist in _both_ stores, with the same value, or the sweep
is unarmed (missing secret → a warning and `exit 0`, because the Vercel cron still covers the shop;
mismatched secret → the app answers 401). Set them per `docs/release-runbook.md` §5 and confirm a run
came back `HTTP 200` with a `reconcile_completed` line.

## Layout

```
src/
├── app/
│   ├── (store)/          storefront pages
│   ├── admin/            (dashboard)/* and login/
│   ├── api/              storefront API   /api/*
│   ├── api/admin/        admin API        /api/admin/*
│   ├── login/
│   └── globals.css       Tailwind entry + design tokens
├── actions/              server actions (dashboard aggregates)
├── components/
│   ├── admin/            admin-specific components (+ admin/ui primitives)
│   ├── ui/               shadcn primitives
│   ├── composites/ modals/ native/
├── config/               site.ts, docs.ts
├── hooks/                client hooks (cart, auth, modals, stores)
├── lib/                  prisma, jwt, cart, catalog, order, rate-limit, utils
├── providers/ state/ types/
└── proxy.ts              single auth proxy for both surfaces

prisma/schema.prisma      one schema for everything
scripts/dev-db.sh         disposable local PostgreSQL
tests/                    e2e + stress (black-box HTTP)
src/generated/prisma/     generated Prisma client — gitignored, never edit
```

## Non-obvious things that will bite you

- **`src/proxy.ts`, not `middleware.ts`.** Next 16 renamed the convention. It guards
  `/profile/**`, `/admin/**`, `/api/**`, and `/api/admin/**`. Public: `/api/auth*`,
  `/api/admin/auth*`, `/api/health`, `/admin/login`. Add new public routes there or they 401.
- **Prisma 7 layout.** The client is generated to `src/generated/prisma` (see the `generator`
  block), and the connection URL comes from `prisma.config.ts`, not `schema.prisma`.
  Prisma 7 no longer reads `.env` on its own — `prisma.config.ts` imports `dotenv/config`
  for exactly that reason. Import the client from `@/generated/prisma/client` (existing code
  often uses a relative path because that folder is not generated until install time).
- **TypeScript strictness is deliberately off.** `strict` and `strictNullChecks` are `false`.
  Do not flip them on as a drive-by cleanup; it is a separate, very large change.
- **`next-env.d.ts` is generated.** Never hand-edit it.
- **`.env` is gitignored; `.env.example` is the source of truth** for configuration keys.

## Code conventions

These are enforced, not preferences:

- **Path alias** `@/*` → `src/*`. Import ordering and grouping are fixed by
  `@trivago/prettier-plugin-sort-imports` — let Prettier rewrite imports instead of
  hand-sorting them.
- **Prettier** (`.prettierrc`): 3-space indent, **no semicolons**, single quotes,
  `trailingComma: es5`, Tailwind classes auto-sorted.
- **ESLint flat config** (`eslint.config.mjs`) with `--max-warnings 0`. Notable enforced rules:
   - `@shadcn/lint` design-system rules: `no-raw-colors`, `no-inline-styles`,
     `no-unknown-classes`, `require-static-classes`, `no-arbitrary-values`, and
     `no-restyle` (only layout/spacing may be overridden).
   - Use design tokens and `cn()` from `@/lib/utils`; never hardcode colors or inline styles.
   - `react-hooks/*` rules are errors: no `set-state-in-effect`, no impure renders,
     no components created during render.
- **Server vs client.** Server components are the default; `'use client'` only where
  interactivity or hooks are required. Data mutations go through `src/actions/` server
  actions or route handlers under `src/app/api/`, not ad-hoc fetch calls in components.

## Configuration

Only two variables are required: `DATABASE_URL` and `JWT_SECRET_KEY` (32+ random chars).
Everything else is optional and degrades gracefully:

- `BLOB_READ_WRITE_TOKEN` — Vercel Blob store; the preferred admin image upload
- `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` — Cloudinary as the second upload destination
- `NEXT_PUBLIC_GOOGLE_OAUTH_ID` + `GOOGLE_OAUTH_SECRET` — Google sign-in
- `MAIL_SMTP_*` — OTP and invoice mail; without it the OTP is logged to the server console
- `NEXT_PUBLIC_URL` — absolute URLs

Copy `.env.example` to `.env`; never commit real secrets.

## When you change something

1. Keep the change inside the existing structure. No new top-level directories, no new
   package manager, no second schema.
2. If you touch a Prisma model, run `npm run db:push` to reconcile the database. There is no seed
   script: the install wizard, the admin panel and real checkouts populate data.
3. If you add a public route, update the whitelist in `src/proxy.ts`.
4. If you add a dependency, use `npm install` (not a second lockfile) and respect
   `legacy-peer-deps` from `.npmrc`.
5. Run `npm run lint && npm run typecheck` before reporting done.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

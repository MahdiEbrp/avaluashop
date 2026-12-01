# AvaluaShop — فروشگاه اینترنتی آوالواشاپ

<div align="center"><h3>Full-Stack E-Commerce Platform</h3><p>TypeScript · Next.js · Prisma ORM · TailwindCSS</p></div>

AvaluaShop is a complete, RTL/Persian-ready e-commerce platform built as a **single Next.js
application**: the customer-facing storefront at `/` and the admin panel at `/admin`. One codebase,
one build, one deployment.

> Rebranded and modernised from the MIT-licensed
> [`sesto-dev/next-prisma-tailwind-ecommerce`](https://github.com/sesto-dev/next-prisma-tailwind-ecommerce).

## 📦 What's inside

```
.                            ONE package — one package.json, one lockfile, one install
├── src/app/(store)/         storefront  —  /
├── src/app/admin/           admin panel —  /admin   (login at /admin/login)
│   ├── (dashboard)/         products, orders, users, categories,
│   │                        banners, brands, payments
│   └── login/
├── src/app/api/             storefront API   —  /api/*
├── src/app/api/admin/       admin API        —  /api/admin/*
├── src/components/ui/       storefront UI primitives
├── src/components/admin/ui/ admin UI primitives (upstream versions diverged)
├── src/lib/                 prisma, jwt, rate-limit, catalog, cart-merge
├── src/proxy.ts             one auth proxy covering both areas
├── prisma/                  schema + seed (shared by both areas)
├── scripts/dev-db.sh        disposable local PostgreSQL
└── tests/                   e2e + stress suites, plus Vitest unit tests
```

Storefront and admin share **one Prisma schema**, one `src/lib/prisma.ts`, one set of auth helpers
and one proxy. Previously they were two apps with duplicated schemas and auth code, then a monorepo
with a workspace — now a single package at the repository root: `npm install` once, `npm run dev`
once, no `-w` flags, no per-workspace `node_modules` to reason about.

## 🥂 Features

- **Next.js 16** App Router, React Server Components, Turbopack builds
- **React 19** + TypeScript 6 (strict typecheck script included)
- Admin dashboard for products, categories, brands, banners, orders, payments and users
- Authentication via JWT in `httpOnly` cookies, enforced in `proxy.ts`
- File uploads with `next-cloudinary`
- Database-stored blog powered by **MDX**
- Email verification, OTP login and invoices via `@react-email/*`
- Dynamic `sitemap.xml` + `robots.txt`, Next Metadata API for SEO
- UI built on **Radix UI** / shadcn-ui primitives and **TailwindCSS**
- Validation with **Zod**, forms with **react-hook-form**
- **Tabapay** payment gateway integration

## 🛠 Tech stack

Dependencies use caret ranges (`^`) and the lockfile pins the exact versions. TypeScript is deliberately held at the
newest **6.x** rather than 7.0: `typescript-eslint` (used by `eslint-config-next`) hard-throws
_"typescript-eslint does not support TS 7.0"_, which would make `npm run lint` unusable.

|                         | Version                                            |
| ----------------------- | -------------------------------------------------- |
| Next.js                 | `16.4.6`                                           |
| React / React DOM       | `19.3.1`                                           |
| TypeScript              | `6.0.3`                                            |
| Prisma / @prisma/client | `7.10.1`                                           |
| TailwindCSS             | `4.3.5` (native `@theme`, no `tailwind.config.js`) |
| Zod                     | `4.6.7`                                            |
| @tanstack/react-table   | `9.3.1`                                            |
| Recharts                | `3.10.1`                                           |
| ESLint                  | `10.15.0`                                          |
| next-cloudinary         | `7.1.0`                                            |
| next-mdx-remote         | `6.0.0`                                            |
| next-themes             | `0.4.6`                                            |
| lucide-react            | `1.73.0`                                           |
| jose                    | `6.2.17`                                           |

### Typography

**Baloo Bhaijaan 2** (Google Fonts, variable 400–800) is the site font for both apps. It is
self-hosted by `next/font/google` with the `arabic` + `latin` subsets and exposed as the
`--font-baloo` CSS variable, wired into Tailwind as `font-sans`.

The root layout renders `<html lang="fa" dir="rtl">`. If you want to run the UI
left-to-right instead, change that one attribute in `src/app/layout.tsx`.

## 🏃 Getting started

```bash
git clone https://github.com/MahdiEbrp/avaluashop
cd avaluashop

# single install — one package, no workspaces
npm install

# configure env
cp .env.example .env
```

Fill in the variables (see [Environment variables](#-environment-variables)), then create the
database schema and seed demo data:

```bash
npm run db:push
npm run db:seed
```

No PostgreSQL handy? `bash scripts/dev-db.sh` provisions one for you: it installs the server if it is
missing, initialises a disposable cluster in `/tmp/avaluashop-pgdata`, starts it on
`127.0.0.1:5432`, pushes the Prisma schema and seeds demo data. It is idempotent, so re-running it is free — which is exactly what
you want after a container restart, when the binaries are gone but the data directory survived.

```bash
npm run db:up       # up + schema + seed   (bash scripts/dev-db.sh up)
npm run db:status   # is it running?
npm run db:down     # stop
```

Run the app:

```bash
npm run dev              # http://localhost:3000              (storefront)
                         # http://localhost:3000/admin/login  (admin panel)
```

### First run: the install wizard

A database without an `InstallationState` row is treated as **not installed**:
every storefront page redirects to `/install`, which is the only page that is
reachable (the admin panel keeps its own login). The wizard is four steps:

1. **System check** — reports whether the database is reachable, whether the
   schema is applied, and whether SMTP is already configured.
2. **Mail** — host/service, port, TLS, account and password. The password is
   sealed with `APP_SETTINGS_ENCRYPTION_KEY` before it is stored, and the step
   only advances after a real test message is delivered. A password that was
   sealed for the _same_ account can be reused on a retry; it is never reused
   for a different address.
3. **Administrator** — name, e-mail, optional phone, password (12+ characters).
4. **Review** — creates the `Owner`, the SMTP setting and the completion marker
   in one transaction behind a Postgres advisory lock, so two tabs cannot create
   two administrators.

Once completed, `/install` redirects to `/admin/login` and the three install
endpoints answer `409 ALREADY_INSTALLED`; a legacy database that already has an
`Owner` but no marker is adopted (`version: "legacy"`) instead of gaining a
second administrator. Administrators sign in with e-mail + password, or with
the OTP flow if their row has no password.

The demo administrator planted by `npm run db:seed` is skipped on a production
`NODE_ENV`, after a completed installation, or when `SEED_DEMO_ADMIN=false`.
If the schema predates these tables, run `npm run db:push`.

Other useful scripts:

```bash
npm run build            # production build
npm run typecheck        # tsc --noEmit
npm run lint             # eslint . — one root config, storefront + admin
npm run format           # prettier
npm run test:e2e         # end-to-end against a live build + database
npm run test:stress      # load / soak
```

## 🔑 Environment variables

The app reads these from `.env` at the repository root:

| Variable                                                  | Required | Notes                                                                      |
| --------------------------------------------------------- | -------- | -------------------------------------------------------------------------- |
| `DATABASE_URL`                                            | ✅       | PostgreSQL connection string (Neon, Supabase, RDS…)                        |
| `JWT_SECRET_KEY`                                          | ✅       | Random 32+ char string used to sign session tokens                         |
| `OTP_PEPPER`                                              | ✅       | Random 32+ char string; keys the HMAC of login codes — no OTP without it   |
| `APP_SETTINGS_ENCRYPTION_KEY`                             | ✅       | 32 bytes (base64 or hex); encrypts the stored gateway credentials          |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`     | ✅       | Shared session store + rate limiter — **required in production** (below)   |
| `NEXT_PUBLIC_URL`                                         | ✅       | Public base URL of the app                                                 |
| `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`                       | ✅       | Cloudinary cloud for product images                                        |
| `CRON_SECRET`                                             | ➖/✅    | 16+ chars; bearer token for `/api/internal/*` — required if the sweep runs |
| `REQUIRE_REDIS_SESSION_STORE`                             | ➖/✅    | `true` fails boot without Redis; the default is memory for local dev       |
| `MAIL_SMTP_SERVICE` / `MAIL_SMTP_USER` / `MAIL_SMTP_PASS` | ➖       | Outgoing mail for OTP + invoices — the install wizard can store it instead |
| `SEED_DEMO_ADMIN`                                         | ➖       | `false` stops `db:seed` planting the demo administrator                    |
| `SMS_API_KEY`                                             | ➖       | sms.ir key for phone OTP and order SMS                                     |
| `NEXT_PUBLIC_GOOGLE_OAUTH_ID` / `GOOGLE_OAUTH_SECRET`     | ➖       | Enables Google sign-in                                                     |

Never commit `.env` — only `.env.example` is tracked.

### Why Redis is required

Sessions are not stored in the cookie alone. A logout (or a ban) writes a
revocation marker to a shared store, and every refresh token is single-use with
rotation and reuse detection. On a serverless platform each request can be
handled by a different instance:

- a refresh token registered by instance A is unknown to instance B, which
  answers `'invalid'` — the customer is logged out after the 60-minute access
  token expires;
- a revoke on A leaves B's view of the session valid, so a logout does not log
  out.

Process memory is therefore a **development-only** fallback. Set
`REQUIRE_REDIS_SESSION_STORE=true` to make a Redis-less boot fail outright
(recommended for anything multi-instance); leave it unset for a single-instance
deployment (the Docker image, a VPS). Without Redis a production boot prints a
`session_store_not_shared` warning and `/api/health` answers
`"sessionStore": "per-instance"` — alert on that field, because that deployment
logs everyone out after an hour on more than one instance. The rate limiter has
the matching `REQUIRE_REDIS_RATE_LIMIT` switch.

### Other operational switches

| Variable                               | Default | Purpose                                                                       |
| -------------------------------------- | ------- | ----------------------------------------------------------------------------- |
| `DATABASE_POOL_MAX`                    | `10`    | Connections per process. Use a pooler and keep this small on serverless       |
| `TABAPAY_SANDBOX`                      | —       | `true`/`false`. Sandbox is never a production default (see `docs/tabapay.md`) |
| `TRUST_PROXY` / `TRUSTED_PROXY_HOPS`   | —       | How `X-Forwarded-For` is read; the rightmost hop is used by default           |
| `REFRESH_REUSE_GRACE_SECONDS`          | `20`    | Window in which a concurrently rotated refresh token is accepted again        |
| `APP_SETTINGS_ENCRYPTION_KEY_PREVIOUS` | —       | Comma-separated old keys, still accepted for decryption (key rotation)        |

### Scheduling

Two schedulers run the pending-payment sweep, on purpose:

- **Vercel cron** (`vercel.json`) — daily at 03:00 UTC. That is the fastest
  schedule a Hobby account allows, and a more frequent expression is not merely
  ignored: it fails the **whole deployment**. On Pro, change it to `0 * * * *`
  (hourly).
- **GitHub Actions** (`.github/workflows/reconcile.yml`) — hourly at :15. This
  is the scheduler that actually keeps the sweep hourly, and the reason a second
  one exists at all: GitHub disables scheduled workflows in a public repository
  after 60 days without a commit, and Vercel's own cron is rate-limited on the
  free plan. Each covers the other's failure mode.

Overlapping runs are safe — the sweep takes a Postgres advisory lock and every
order transition is a compare-and-set — and a run that loses the lock reports
`skippedForConcurrentRun`.

## 🗄 Database

Prisma ORM works with any PostgreSQL database.

Prisma 7 uses a driver adapter (`@prisma/adapter-pg`) and reads the connection string from
`prisma.config.ts` rather than from `schema.prisma`. The client is generated into
`src/generated/prisma` on `postinstall`.

```bash
npm run db:push     # apply schema
npm run db:seed     # seed demo data
npm run db:studio   # browse data
```

There is a **single** schema at `prisma/schema.prisma` shared by the storefront and the admin
panel (previously two identical copies that had to be kept in sync by hand).

## 🛸 Deploying

It is now **one Vercel project**:

| Setting        | Value                   |
| -------------- | ----------------------- |
| Root Directory | `.` (repository root)   |
| Framework      | Next.js (auto-detected) |
| Build Command  | `next build` (default)  |

Set the environment variables from the table above, then deploy.

```bash
vercel
```

One domain serves everything: `/` is the storefront, `/admin` is the admin panel.

## 🧹 Design-system linting

Linting is not just "does it parse". The repo runs [`@shadcn/lint`](https://github.com/shadcn-ui/lint)
across every `.ts`/`.tsx` file in the repository — storefront **and** admin — and **all six rules are
errors**. They are not advisory, and they are all currently at zero.

| rule                     | what it enforces                                                            | findings |
| ------------------------ | --------------------------------------------------------------------------- | -------- |
| `no-restyle`             | a primitive owns its colour/typography/shape/motion; callers pick a variant | **0**    |
| `no-raw-colors`          | no `neutral-200`, `red-700`, `zinc-900`… — only theme tokens                | **0**    |
| `no-arbitrary-values`    | nothing off the spacing/radius/type scale                                   | **0**    |
| `no-inline-styles`       | no `style={{…}}` for anything a class can express                           | **0**    |
| `no-unknown-classes`     | every class must be one Tailwind actually emits                             | **0**    |
| `require-static-classes` | class lists must be static strings, so they can be analysed                 | **0**    |

`no-restyle` allows `layout` and `spacing` (composition at the page level is normal); everything
else must live in the primitive. `no-arbitrary-values` allows only intrinsically relational
geometry — viewport units, percentages, `calc()`, `inherit` — everything else must be a token.

**There are no warnings.** `npm run lint` is `eslint . --max-warnings 0`, so a single warning fails
the build exactly like an error does. The current run is **0 problems across 238 files**.

That covers all **729 rules: 601 at `error`, 0 at `warn`, 128 off** (each off-rule for a stated
reason). Eight plugins are stacked on top of `eslint-config-next`: `typescript-eslint`
(`strictTypeChecked` + `stylisticTypeChecked`, i.e. full type-aware linting through
`projectService`), `unicorn`, `sonarjs`, `import-x`, `jsx-a11y` (the `strict` preset),
`eslint-comments`, `no-secrets` and `security` — the last two promoted to `error` rule by rule.
`eslint-config-next` ships 24 of its own rules at `warn` and switches off
`react/jsx-no-target-blank`; those are raised to `error` in the root config too. The full list and
the per-plugin counts live in `eslint.config.mjs`.

Everything the stricter set surfaced was fixed at the source — 3,379 findings on the first
type-aware run, 0 now. No `eslint-disable` comment exists anywhere in the tree: the last three
(file-level `no-img-element` and an unnamed `eslint-disable-next-line` in `CompareImage`, plus a
`@ts-ignore` on the legacy `defaultProps` bag) were replaced with `<Image fill>`, a complete
dependency array and destructured parameter defaults.

The React 19 compiler rules are on and clean too. `react-hooks/set-state-in-effect` used to have 19
findings; all three idioms behind them were replaced rather than muted:

| idiom                                                             | replacement                                                              |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `useState(false)` + `useEffect(() => setMounted(true), [])`       | `useIsClient()` — `useSyncExternalStore` with a `false` server snapshot  |
| `useEffect(() => setValue(prop), [prop])`                         | `useSyncedState(prop)` — React's documented "adjust state during render" |
| copying a value into state from an effect (user, cart, `loading`) | derive it during render, or read it as an external store                 |

The guest cart is now a real external store (`useLocalCart`), and `loading` in the user context is
`authenticated && user === null` instead of a second piece of state kept in sync by hand.

Two narrowly-scoped exemptions remain, both because the rule cannot physically be satisfied:

- `src/emails/**` — react-email renders through its own `<Tailwind>` runtime, which knows the stock
  palette but not this project's `@theme` tokens; a semantic token would emit
  `hsl(var(--…))` into an email client with no stylesheet to resolve it. `no-inline-styles`,
  `no-raw-colors` and `no-arbitrary-values` are off for these three files. The other three rules
  still apply.
- `src/components/native/CompareImage.tsx` — a before/after slider that measures natural pixel
  dimensions at runtime and writes them into transforms. Only `no-inline-styles` is off.

### What the linter actually caught

Enabling it was not cosmetic. It found genuine breakage:

- `callout`, `tweet`, `author` and `origin-top-center` were **not real Tailwind classes** — no CSS
  was ever generated for them, so those styles silently did nothing.
- `destructive` on toast actions was a dead marker class; those selectors now key off
  `data-variant="destructive"`, matching upstream shadcn.
- `border-neutral-200 bg-white dark:bg-neutral-700`-style pairs were hardcoded duplicates of the
  theme. All 46 distinct raw colours (132 usages) now go through semantic tokens, which is also why
  dark mode stopped needing hardcoded overrides.

## 🧪 Tests

Three suites. The unit suite is fast and hermetic; the other two are real: they boot the production
build (`next start`) against a live PostgreSQL and talk to it over HTTP.

```bash
npm run test:unit            # Vitest, 1,534 tests across 81 files
npm run test:unit:coverage   # the same, gated at 100% on every metric
npm run test:e2e             # 79 assertions
npm run test:stress          # 9 assertions, ~55s
npm test                     # e2e then stress
```

**`test:unit`** runs two Vitest projects (node for `tests/unit/**/*.test.ts`, jsdom for
`tests/unit/**/*.test.tsx`) with `tests/setup.ts` pinning a deterministic environment. Prisma,
`next/headers`, `next/navigation`, `next-intl` and the font loader are replaced by doubles in
`tests/stubs` and `tests/unit/support`, so no database or network is needed. `test:unit:coverage`
enforces **100% lines, branches, functions and statements** over `src/**`; `v8 ignore` comments are
reserved for provably unreachable guards and each one says why.

`DATABASE_URL` and a seeded database are required (`npm run db:push && npm run db:seed`). The suites
default to `postgresql://shop:shop@127.0.0.1:5432/avaluashop`; override with the `DATABASE_URL`
environment variable. `TEST_PORT` changes the port (default `3100`) — the harness refuses to start
if something already answers there, so you never accidentally test a stale build.

**`test:e2e`** covers:

- every page renders, and every gated page redirects anonymous visitors to its login screen
- every `/api/**` route answers without redirecting and with a non-empty body
- the full auth matrix: anonymous → 401, invalid token → 401 + cookie cleared, valid → 200
- a **real OTP login** (`otp/email/try` → read the code → `otp/email/verify`), not a forged token
- the storefront contract: purchasable items stay purchasable (price > 0, buy control present) and
  the cart accepts, updates and removes a real product
- a full admin **create → read → update → delete** cycle against the database
- validation (missing title → 400) and authorisation (anonymous write → 401, nothing persisted)
- RTL, the Baloo Bhaijaan 2 font stack, and page-weight sanity

It found four real defects on its first run, all now fixed: `DELETE /api/admin/brands/[id]` hit
`prisma.category` and returned 500, `GET /api/profile` returned 500 for an unverified account, both
logout endpoints redirected instead of answering 200, and the admin brand route's log tags were
copy-pasted from categories.

**`test:stress`** ramps 10 → 25 → 50 → 100 concurrent closed-loop clients for 10s each over real
keep-alive sockets, then a 50-client authenticated API burst, then a 400-request simultaneous spike.
It asserts zero dropped connections, zero 5xx, every response a 200, p95 under 4s, throughput that
does not collapse, and server RSS that does not run away. Latest run: **5,894 requests, 0 errors,
peak 228 req/s** (authenticated JSON), 400/400 on the spike, 228 MB → 396 MB RSS.

## 📝 Notes

- Database-backed routes render dynamically (`export const dynamic = 'force-dynamic'`), so new
  products and orders appear immediately and `next build` does not require a live database.
- `middleware.ts` has been migrated to Next 16's `proxy.ts`.
- Schema releases follow `docs/release-runbook.md` (diff → backup → apply → verify → rollback);
  launch-time environment checks live in `docs/staging-signoff.md`.
- Any `NODE_ENV=production next build` production build is what the test suites run against.
- MIT licensed — see [LICENSE.md](./LICENSE.md). Original work © Sesto-Dev.

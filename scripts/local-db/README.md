# A real local database, and screenshots of it

Everything here exists to answer one question against real data: *what does this
app actually look like when it is running?* No fixtures bypass validation —
the seed talks to the same HTTP endpoints a browser does.

## Why this is not `prisma db push`

`db push` needs Prisma's schema-engine **binary**, which Prisma downloads from
`binaries.prisma.sh` on first use. Where only the npm registry is reachable,
that download fails and `prisma generate` / `db push` cannot run at all.

Three substitutes make the loop work anyway:

| Missing | Substitute |
|---|---|
| PostgreSQL server | `@electric-sql/pglite-socket` — real PostgreSQL 17 compiled to WASM, speaking the wire protocol on 5432 |
| `prisma` schema-engine binary | `ddl-from-schema.mjs` — the schema is declarative, so the DDL is a function of it |
| Prisma client | `prisma generate` works once `PRISMA_SCHEMA_ENGINE_BINARY` points at any executable file; generation reads the schema through WASM and never runs the binary |
| Chromium | `@sparticuz/chromium` (the browser), plus the NSS/NSPR libraries inside its own `al2023.tar.br` |

## Bring it up

```bash
# 1. Database. Any PostgreSQL client can connect on 127.0.0.1:5432.
npx @electric-sql/pglite-socket --db /tmp/pgdata --port 5432 --host 0.0.0.0 -m 20

# 2. Schema. Writes DDL from prisma/schema.prisma, then applies it.
node scripts/local-db/ddl-from-schema.mjs > /tmp/schema.sql
psql "$DATABASE_URL" -f /tmp/schema.sql

# 3. Prisma client. The engine binary is a placeholder; only its presence is
#    checked — generation itself runs on WASM.
env PRISMA_SCHEMA_ENGINE_BINARY=/tmp/placeholder npx prisma generate

# 4. App.
npm run dev

# 5. Data. Completes the install wizard (first administrator), then creates
#    brands, categories, 12 products, banners, shipping, tax, customers and
#    orders — all through the real API.
node scripts/local-db/seed.mjs

# 6. Pictures.
node scripts/local-db/shoot.mjs artifacts/screens
```

`verify-design.mjs` is the *assertive* counterpart to `shoot.mjs`: instead of
photographing pages it measures them, because the things it checks — whether the
dialog is actually centred, whether the row menu escaped the table's scroll
wrapper, whether the table or the cards are the visible layout — cannot be
judged from source. It prints a JSON report and fails loudly when a check does
not hold.

```bash
node scripts/local-db/verify-design.mjs artifacts/verify
```

`seed.mjs` is idempotent: it reads what exists and creates only what does not,
so re-running it is safe. It also writes the placeholder product images the
media allowlist requires (`/dev/*.png`; the app rejects arbitrary external
hosts, which is the point of `mediaUrlSchema`).

### What the seed can and cannot reach

Everything below is a real limitation of a shop with no SMS provider and no
payment gateway, not a shortcut in the script:

- **Shopper sign-in.** The OTP is random, hashed, and sent by SMS — and
  `SMS_API_KEY_NOT_CONFIGURED` means nobody receives it. The seed therefore
  recovers the code from the stored HMAC, which is only possible because it can
  read `OTP_PEPPER` from the same `.env`. Walk the six digits to see it happen.
- **Orders stay unpaid.** Payment state is written only by the gateway
  lifecycle, and delivery of a `PendingPayment` order is refused by design, so
  the orders this seed creates read «در انتظار پرداخت» in the panel. That is the
  correct state for an order nobody paid.
- **`@default` 5-second transactions.** Prisma's interactive-transaction
  default, against PGlite (WASM Postgres), is tight enough that the payment
  reservation occasionally exceeds it. Prisma then rolls back and the route
  releases the order — cancelling it and restoring stock. Reproduce with
  `node scripts/local-db/seed.mjs` after a few checkouts.

## Credentials

The seed prints nothing secret, and the defaults live in the scripts:

- admin — `admin@avalunashop.test` / `Demo-Admin-Passphrase-2026`
- customers — phones `09121234567`, `09127654321`, `09351112233`, each signed
  in through the real OTP handshake

These are development credentials against a throwaway database. Nothing in
`src/` contains them, and `.env` (generated locally) is gitignored.

## The screenshot harness

`shoot.mjs` signs in once, then captures each route at 1440×900 and 390×844.
It keeps **one browser context across both widths** — a second context starts
anonymous, and every "mobile" shot comes back as the login page.

A route is only reported `ok` after its ready selector appears. An earlier
version screenshotted whatever was on screen, which meant eleven identical
images of the login form and no way to tell.

## What this found

Running it against the real app surfaced four defects that unit tests could not
see, because every one of them is about the server/client boundary or about
what a component *renders*, not what it computes:

1. **`/admin` answered 500.** `RevenueKpiCard` is a Client Component and took
   `icon: LucideIcon` from a Server Component. The icon is a function
   (`{ render: function Wallet }`), so React refused it — the same class of bug
   as the `/admin/products` outage. The prop is now a name, resolved on the
   client from a module-level map.
2. **The admin sidebar hid the content on phones.** A 248px `shrink-0` rail on
   a 390px viewport left ~142px for the table. `AdminMobileNav` already existed
   in the top bar; the rail only needed to be `max-lg:hidden`.
3. **Every product price read «۲٬۴۰۰٬۰۰۰ تومان تومان».** `formatter.format`
   already appends the unit and the cell added it again.
4. **Stock and sales counts read «۳۰ تومان» and «۱۲ تومان».** The same money
   formatter was used for counts; `formatter.number` now exists for that.

## Tests

`tests/unit/scripts/ddl-from-schema.test.ts` covers the generator's real
failure modes — camelCase referential actions, nested default parentheses,
foreign keys emitted before their target, and the implicit join tables Prisma
invents without naming them in the schema.

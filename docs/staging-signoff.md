# Staging sign-off before accepting real orders

Some items in the audit are **not code**: they are facts about the deployed environment that no test
in this repository can prove. This file lists them so the launch is a checklist rather than a hope.
Each one needs a person with production or sandbox credentials; none of them should be automated into
a deploy.

Run this against staging, with production values only after the sandbox pass is green.

---

## 1. Secrets and encryption

- [ ] `JWT_SECRET_KEY`, `OTP_PEPPER`, `APP_SETTINGS_ENCRYPTION_KEY` and `CRON_SECRET` are set, each at
      or above its documented minimum length (see `AGENTS.md` → _Configuration the app refuses to boot
      without_).
- [ ] The encryption key **decrypts** the stored Tabapay merchant credential. A key that cannot decrypt
      is indistinguishable from "no gateway" until the first real payment: re-save the credential from
      the admin settings page after any key rotation.
- [ ] `NEXT_PUBLIC_URL` (and `APP_URL`) is the real public origin. Open `/sitemap.xml`, `/robots.txt`
      and a product page's `<meta property="og:url">` and confirm none of them says `localhost`.
- [ ] The runtime database role is **DML-only** (`SELECT, INSERT, UPDATE, DELETE`); schema changes go
      through the separate `DIRECT_DATABASE_URL` role. Verify by trying a harmless `CREATE TABLE` with
      the runtime role — it must be refused.
- [ ] If the deployment runs more than one instance, `UPSTASH_REDIS_REST_URL`/`_TOKEN` are set,
      `REQUIRE_REDIS_RATE_LIMIT=true` and `REQUIRE_REDIS_SESSION_STORE=true`, so a missing Redis fails
      boot instead of silently falling back to per-instance memory. `GET /api/health` must report
      `"sessionStore": "shared"`.

## 2. Tabapay, end to end (sandbox first)

- [ ] Admin → settings: provider is **active** and in **sandbox** mode with a valid merchant key.
- [ ] Checkout → payment creates a transaction, redirects to the gateway, and the callback lands on
      `/api/payments/tabapay/callback`.
- [ ] The order becomes `Paid`, the receipt shows the order number and amount, and the customer
      receives the confirmation SMS/email (or a `notification_failed` log line with a redacted
      recipient — never a full phone number or a code).
- [ ] **Duplicate callback** (hit the callback URL twice): the second call must not re-notify and must
      not double-apply anything. It redirects to the same success state.
- [ ] **Abandoned payment** (close the tab at the gateway): the order stays `PendingPayment`, then the
      reconcile sweep releases or flags it. Confirm the sweep log line:
      `{"event":"reconcile_completed",…}` and, when stuck orders exist, `"severity":"warning"` plus
      their ids in `manualReconciliationOrderIds`.
- [ ] **Disabled provider**: switch the provider off in admin and try to pay. The customer gets the
      "gateway not configured" answer, not a 500, and the reserved stock is released.
- [ ] **Gateway timeout** during create: the reservation is kept (never released), because the
      provider may have created a token. Confirm no stock is resold behind an in-flight payment.
- [ ] Amounts cross the boundary correctly: a Toman amount `X` reaches the gateway as `10 × X` Rial.
      Compare the gateway dashboard against the order's `payable`.

## 3. Notifications

- [ ] SMS: `SMS_API_KEY` set, an OTP arrives, and the OTP route answers the same generic response for
      a known and an unknown number (no account enumeration).
- [ ] Email: SMTP credentials valid, an order confirmation and a shipping confirmation with tracking
      number arrive, both in Persian and RTL.
- [ ] A deliberately broken SMS key produces one structured `notification_failed` line and does **not**
      fail the business action (the payment still counts, the order still ships).
- [ ] Point the log drain's alert at `event:"notification_failed"` — a notification nobody watches is
      a notification nobody receives.

## 4. Scheduling

- [ ] Exactly **one** scheduler owns the pending-payment sweep: the GitHub Actions workflow
      `.github/workflows/reconcile.yml` every 15 minutes, authenticated with `CRON_SECRET`.
      `vercel.json` must contain no `crons` entry for that path.
- [ ] `CRON_SECRET` and `APP_URL` are set as **GitHub repository secrets** as well as Vercel
      environment variables, with identical values (`gh secret list` shows both names). A secret that
      exists only in Vercel leaves the sweep unarmed — see `docs/release-runbook.md` §5.
- [ ] A manual run of the workflow answers `HTTP 200` with a `reconcile_completed` line, proving the
      two secrets match and the route is reachable.
- [ ] A failed run notifies a human (Actions failure notification, or a monitor on the workflow).
- [ ] A run that reports `manualReconciliationOrderIds` raises a warning a human actually sees; the
      workflow annotates the run, but the alert has to reach someone.

## 5. Shipping

- [ ] Live carrier quoting is **off**. The admin shipping methods are manual/flat rates, and the admin
      page says so. No request is sent to Post, Tipax or Chapar.
- [ ] Each active method has a price, and the checkout shows exactly that price.
- [ ] Fulfilment requires a tracking number before an order can move to `Shipped` or `Delivered`; the
      customer receives it in the shipping email.
- [ ] Before enabling a live carrier, build the adapter from the official provider API contract:
      credentials encrypted server-side and entered in the admin panel, allowlisted endpoints,
      timeouts, retries and idempotency, plus parcel weight/dimensions. (The internal carrier
      contract and registry that shipped with PR #40 were removed as unused; a live adapter must
      not re-add placeholder endpoints.)

## 6. Support and policy

- [ ] `/terms`, `/shipping`, `/returns` and `/contact` are reachable and linked from the footer, the
      checkout summary and the sitemap.
- [ ] The copy matches reality: prices in Toman, delivery priced at checkout, refunds **manual and
      outside the gateway**, support hours and phone number correct.
- [ ] Someone is named as the owner of delivery issues, returns and manual refunds.

## 7. Recovery

- [ ] `docs/release-runbook.md` has been rehearsed at least once against a copy of production: backup,
      restore, verify.
- [ ] The previous deployment can be redeployed by one person in under five minutes.

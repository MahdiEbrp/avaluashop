# ادغام `Owner` در `User`، نقش‌ها و بازسازی صفحهٔ کاربران — چک‌لیست اجرا

> **وضعیت:** `- [ ]` انجام‌نشده · `- [x]` انجام‌و‌تأییدشده · `- [ ] BLOCKED: …` ممکن‌نبودن با دلیل
>
> این سند از یک ارزیابی بیرونی صفحهٔ «مشتریان» آمده است، ولی سه تصمیم آن با
> خواندن کد عوض شد. هر جای دیگری که این سند با آن ارزیابی اختلاف دارد، **این
> سند درست است** و دلیلش همان‌جا نوشته شده.

## قواعد

هر ردیف فقط با **هر چهار** شرط تیک می‌خورد:

1. کد نوشته شده باشد؛
2. تست یا گاردی آن را نگه دارد؛
3. `npm run lint` و `tsc -p tsconfig.test.json --noEmit` سبز باشند؛
4. یک خط **شواهد** با مسیر فایل و نام تست زیر تیک باشد.

هر تسک یک commit جدا دارد. هیچ commit نباید lint یا تست را بشکند.
یک تست که خودش با کد خراب **قرمز نشود**، تست نیست و تیک نمی‌خورد.

## تصمیم‌های قطعی‌شده

| # | تصمیم | چرا |
|---|---|---|
| D1 | `Owner` حذف و در `User` ادغام می‌شود | یک آدرس ایمیل امروز می‌تواند در دو جدول باشد و هیچ آزمونی نمی‌گیردش. ادغام این را ساختاراً ناممکن می‌کند، و یکی از دو مشکل بلوک‌لیست نشست را هم حذف می‌کند. |
| D2 | نقش‌ها در جدول `Role` + پیوند `UserRole`، **نه enum و نه آرایه** | «نقش جدید در آینده» یعنی `INSERT`، نه مهاجرت `ALTER TYPE`. یک مدیر می‌تواند چند نقش داشته باشد. |
| D3 | **مجوزها در کد می‌مانند** (`src/lib/permissions.ts`)، نه در ستون `Role.permissions` | یک `UPDATE` روی ردیف DB نباید بتواند دسترسی بدهد. `Role` فقط برچسب، `isSystem` و `rank` را نگه می‌دارد. |
| D4 | `User.isCustomer` جدا از نقش‌ها | `roles` مال `/admin` است، `isCustomer` مال `/login`. اگر مدیر `isCustomer = true` بگیرد، درِ OTP مشتری باز می‌شود — دقیقاً همان چیزی که D1 در صدد بستنش است. |
| D5 | مهاجرت یک‌بارمصرف و idempotent، با `DO $$ ... IF to_regclass(...) $$` | `scripts/vercel-build.sh` هر فایل `prisma/sql/` را **در هر بیلد** اجرا می‌کند و لجر gate نیست. یک `DROP TABLE` بدون گارد، بیلد دوم را می‌شکند. |
| D6 | نقش‌ها ثابت‌اند ولی `Role` قابل گسترش است | `permissions.ts` مجموعهٔ ثابتی از کلیدهای مجوز دارد؛ افزودن نقش = `INSERT` در `Role` + یک ردیف در ماتریس. این یک دیپلوی می‌خواهد، و همین است که یک ردیف DB را از دادن دسترسی ناتوان می‌کند. |

## نقش‌ها و ماتریس پایه

۱۴ بخش واقعی API (شمرده شده از `src/app/api/admin/`):

`orders` · `payments` · `codes` · `products` · `categories` · `brands` · `attributes` ·
`attribute-groups` · `banners` · `users` · `shipping-methods` · `tax-rates` ·
`payment-providers` · `settings`

| نقش (`Role.id`) | برچسب | بخش‌ها | `rank` |
|---|---|---|---|
| `owner` | مالک | همه، خواندن+نوشتن | 100 |
| `admin` | مدیر | همه به‌جز `settings` نوشتن | 80 |
| `sales` | مدیر فروش | `orders`, `payments`, `codes` | 60 |
| `catalog` | مدیر کاتالوگ | `products`, `categories`, `brands`, `attributes`, `attribute-groups` | 60 |
| `support` | پشتیبان | `orders`, `users` — **فقط خواندن** | 40 |

`rank` برای قانون «کسی نمی‌تواند نقشی هم‌رده یا بالاتر از خودش بدهد» است.

---

# فاز ۰ — پیش‌پرواز (شکستن، نه ساختن)

هدف: قبل از هر تغییر مدل، **ثابت کنیم** ادغام بی‌خطر است. اگر نباشد، همین‌جا می‌ایستیم.

- [ ] P0.1 شمارش تصادم ایمیل/تلفن بین `Owner` و `User`

  **ابزار ساخته و آزموده شد** (`scripts/audit/owner-user-collisions.mjs`،
  ۷ تست با PGlite واقعی). اجرا روی کپی دیتابیس واقعی هنوز انجام نشده — بدون
  `DATABASE_URL` این تسک تیک نمی‌خورد.

  **روش:** اسکریپت یک‌بارمصرف `scripts/audit/owner-user-collisions.mjs` (خواندن‌فقط) که دو کوئری می‌زند:

  ```sql
  SELECT o.id, o.email FROM "Owner" o
    JOIN "User" u ON lower(o.email) = lower(u.email);
  SELECT o.id, o.phone FROM "Owner" o
    JOIN "User" u ON o.phone = u.phone;
  ```

  **شواهد لازم:** خروجی روی یک کپی از دیتابیس واقعی. صفر = ادامه. بیشتر از صفر =
  `BLOCKED` با لیست، و تصمیم ادمین برای هر ردیف.

  **چرا:** `User.email` و `User.phone` یکتا هستند. اگر یک `Owner` ایمیلش با یک
  `User` یکی باشد، `INSERT` با `unique_violation` می‌شکند — **در وسط مهاجرت**.

- [x] P0.2 تأیید اینکه `Owner.id` جایی به‌عنوان FK استفاده نمی‌شود

  **شواهد:** `grep -n "Owner" prisma/schema.prisma` فقط دو خط برمی‌گرداند:
  تعریف `model Owner` (۸۲) و یک کامنت (۱۰۸). هیچ مدلی `Owner` را ارجاع نمی‌دهد،
  پس `DROP TABLE "Owner"` بدون `CASCADE` ممکن است.

  **روش:** `grep -rn "ownerId" prisma/schema.prisma` — انتظار: صفر.
  تأیید دوم: `SELECT conname, confrelid::regclass FROM pg_constraint WHERE confrelid = '"Owner"'::regclass;`

  **چرا:** اگر جدولی FK به `Owner` داشته باشد، `DROP TABLE` نیاز به `CASCADE` دارد و
  `CASCADE` چیزهایی را می‌اندازد که در P0.1 ندیدیم.

- [ ] P0.3 فهرست مدیرانی که با `id` جلسهٔ فعال دارند (برای runbook)

  **شواهد:** تعداد `SELECT count(*) FROM "Owner"`. همهٔ این‌ها بعد از دیپلوی
  یک‌بار باید دوباره وارد شوند — در `docs/release-runbook.md` نوشته می‌شود.

---

# فاز ۱ — مدل و مهاجرت

## ۱.۱ اسکیما

- [ ] P1.1 افزودن `isCustomer` به `User`

  ```prisma
  /// Whether this person may sign in to the storefront (`/login`). Distinct
  /// from `roles`, which gate `/admin`: an administrator without it cannot use
  /// the customer OTP door, so promoting someone does not silently widen the
  /// way into their account.
  isCustomer Boolean @default(true)
  ```

  **انجام شد** — همراه `isActive` (P2.5) و چهار ستون رمز، در یک تغییر
  اسکیما. `prisma generate` موفق، و ۹۱۷ تست API بدون تغییر سبز ماند.

  **توجه:** پیش‌فرض `true` است، چون **همهٔ ردیف‌های موجود `User` مشتری‌اند**.
  وقتی `Owner` ها کپی شدند، آن `INSERT` صریحاً `false` می‌گذارد.

- [ ] P1.2 افزودن ستون‌های رمز مدیر به `User`

  `passwordHash String? @db.Text` · `passwordUpdatedAt DateTime?` ·
  `passwordResetHash String? @unique` · `passwordResetExpiresAt DateTime?`

  **چرا روی `User` و نه جدول جدا:** همان چیزی که الان `Owner` دارد؛ ولی حالا
  یک ستون nullable روی ردیفی که مشتری هم می‌تواند باشد. یک مشتری هیچ‌وقت مقدار
  نمی‌گیرد، و `GET /api/admin/users` این ستون‌ها را `select` نمی‌کند.

- [ ] P1.3 مدل `Role` و `UserRole`

  ```prisma
  model Role {
    id          String  @id            // 'owner' | 'admin' | 'sales' | 'catalog' | 'support'
    labelKey    String                  // translation key, not English text
    /// Higher grants more. A holder cannot assign a role at or above its own.
    rank        Int
    /// Boot roles the code depends on; cannot be deleted from the panel.
    isSystem    Boolean @default(false)
    users       UserRole[]
    createdAt   DateTime @default(now())
  }

  model UserRole {
    userId String
    roleId String
    user   User @relation(fields: [userId], references: [id], onDelete: Cascade)
    role   Role @relation(fields: [roleId], references: [id], onDelete: Restrict)
    assignedById String?
    assignedAt   DateTime @default(now())
    @@id([userId, roleId])
    @@index([roleId])
  }
  ```

  **`onDelete: Restrict` روی `role` عمدی است:** حذف یک نقش که به کسی داده شده
  باید خطا بدهد، نه بی‌صدا نقش را از مدیر بگیرد.

  **`@@id([userId, roleId])`** یعنی یک نقش دوبار به یک نفر داده نمی‌شود —
  یک باگ واقعی که در طراحی بدون کلید مرکب دیده می‌شود.

- [ ] P1.4 `User.roles UserRole[]`

  **نکته:** نام `roles` روی `User` به `UserRole[]` اشاره می‌کند، نه `Role[]`.
  این عمدی است: `UserRole` جای `assignedAt`/`assignedById` است و بدون آن‌ها
  نمی‌فهمیم چه کسی چه نقشی را کِی داده.

## ۱.۲ مهاجرت SQL — پرخطرترین تسک این سند

- [x] P1.5 `prisma/manual/2027-01-05-merge-owner-into-user.sql`

  **مسیر عوض شد:** ابتدا در `prisma/sql/` بود، ولی `vercel-build.sh` همهٔ
  آن پوشه را روی **هر دیپلوی** اجرا می‌کند — یعنی یک `DROP TABLE` به‌خاطر باز
  شدن یک PR اجرا می‌شد. به `prisma/manual/` منتقل شد و یک تست، نبودنش در
  `prisma/sql/` را تضمین می‌کند. راهنمای اپراتور: `prisma/manual/README.md`.

  **نوشته و روی PostgreSQL واقعی (PGlite) آزموده شد** — ۹ تست، شامل هر سه
  شاهدِ لازم: (۱) دو بار اجرا و no-op بودن بار دوم، (۲) تصادم ایمیل →
  `RAISE EXCEPTION` با هر دو جدول دست‌نخورده، (۳) `isCustomer = false` برای
  تعداد دقیق مدیران.
  **اعتبارسنجی شد:** گارد `to_regclass` را برداشتم → دو تست قرمز شد، از جمله
  تست رفتاری «no-op on the second run».

  **ساختار اجباری:**

  ```sql
  -- Move every administrator into "User", then drop "Owner".
  --
  -- Idempotent by guard, not by hope: vercel-build re-runs every file in this
  -- directory on every deploy, and the ledger is audit-only by design. Wrapped
  -- in one block so a second run sees the table gone and does nothing.
  DO $$
  BEGIN
    IF to_regclass('public."Owner"') IS NULL THEN
      RETURN;
    END IF;

    IF EXISTS (
      SELECT 1 FROM "Owner" o JOIN "User" u ON lower(o.email) = lower(u.email)
    ) THEN
      RAISE EXCEPTION 'Owner/User email collision — run scripts/audit/owner-user-collisions.mjs';
    END IF;

    -- 1. copy, keeping the id so tokens and audit rows stay coherent
    INSERT INTO "User" (id, email, phone, name, avatar, "otpHash", "otpExpiresAt",
                        "otpAttempts", "passwordHash", "passwordUpdatedAt",
                        "passwordResetHash", "passwordResetExpiresAt",
                        "isCustomer", "createdAt", "updatedAt")
    SELECT id, email, phone, name, avatar, "otpHash", "otpExpiresAt",
           "otpAttempts", "passwordHash", "passwordUpdatedAt",
           "passwordResetHash", "passwordResetExpiresAt",
           false, "createdAt", "updatedAt"
    FROM "Owner";

    -- 2. seed the four boot roles and attach 'owner' to every migrated row
    INSERT INTO "Role" (id, "labelKey", rank, "isSystem")
    VALUES ('owner','adminRoles.owner',100,true),
           ('admin','adminRoles.admin',80,true),
           ('sales','adminRoles.sales',60,true),
           ('catalog','adminRoles.catalog',60,true),
           ('support','adminRoles.support',40,true)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO "UserRole" ("userId", "roleId")
    SELECT id, 'owner' FROM "Owner"
    ON CONFLICT DO NOTHING;

    -- 3. only now
    DROP TABLE "Owner";
  END $$;
  ```

  **شواهد لازم — هر سه:**
  1. روی یک PGlite تازه از `schema.prisma`، دو بار پشت‌هم اجرا و بار دوم no-op.
  2. روی دیتابیس کپی‌شده با یک ردیف `Owner` و یک `User` هم‌ایمیل → `RAISE EXCEPTION`.
  3. `SELECT count(*) FROM "User" WHERE "isCustomer" = false` برابر تعداد `Owner` قبل.

  **چرا `DO $$`:** `scripts/split-sql.mjs` از dollar-quote آگاه است
  (در `2026-12-04-catalog-attributes-variants.sql` هم استفاده شده). بدون آن،
  `;` داخل بلاک، عبارت را نصف می‌کند.

  **یک تله که باید رد شود:** `INSERT ... SELECT ... FROM "Owner"` بعد از
  `DROP TABLE` در اجرای دوم خطا می‌دهد. گارد `to_regclass` بالای بلاک باید
  `RETURN` کند **قبل از** هر ارجاع به جدول — نه بعدش. PostgreSQL کل بلاک را
  یک‌جا پارس می‌کند ولی ارجاع در زمان اجرا حل می‌شود، پس این ساختار درست است.
  **تست P1.6 [۲] همین را می‌سنجد.**

- [x] P1.6 تست مهاجرت

  **شواهد:** `tests/unit/scripts/merge-owner-migration.test.ts` — ۹ تست، همه
  روی PGlite واقعی. خودِ فایل `DO $$` متوازن دارد و `splitStatements` آن را
  **یک** عبارت می‌شمارد (assert مستقیم روی `splitStatements`).

  `tests/unit/scripts/merge-owner-migration.test.ts`:
  1. فایل الگوی نام‌گذاری `YYYY-MM-DD-*.sql` را دارد و `list-sql.mjs` پیدایش می‌کند.
  2. `DO $$` باز و بسته متوازن است و `split-sql.mjs` آن را **یک** عبارت می‌شمارد.
  3. گارد `to_regclass` **قبل از** اولین ارجاع به `"Owner"` در متن است (assert روی ترتیب ایندکس رشته).
  4. `RAISE EXCEPTION` روی تصادم ایمیل وجود دارد.
  5. هیچ `INSERT` ی `isCustomer = true` برای مدیران ندارد.

  **چرا [۳] به‌صورت تست:** همان تله‌ای است که یک بازنویسی ساده می‌شکند و هیچ
  آزمون رفتاری نمی‌گیردش.

## ۱.۳ پاک‌سازی وابستگی‌ها

- [ ] P1.7 `prisma.owner.*` → `prisma.user.*` در ۱۱ فایل

  فهرست کامل (از grep، نه از حافظه):

  ```
  src/app/admin/(dashboard)/users/page.tsx
  src/app/admin/(dashboard)/users/owners/[ownerId]/page.tsx
  src/app/api/admin/auth/otp/email/try/route.ts
  src/app/api/admin/auth/otp/email/verify/route.ts
  src/app/api/admin/auth/password/route.ts
  src/app/api/admin/auth/reset-password/route.ts
  src/app/api/admin/owners/[ownerId]/reset-password/route.ts
  src/app/api/admin/owners/[ownerId]/route.ts
  src/app/api/auth/refresh/route.ts
  src/components/admin/session-user.ts
  src/lib/install-state.ts
  ```

  **هر کوئری باید `roles: { some: { roleId: ... } }` یا `roles: true` را صریح
  بگوید** — چون `User` شامل مشتریانی است که مدیر نیستند. یک
  `prisma.user.findUnique({ where: { email } })` در مسیر ورود مدیر **مشتری را
  به‌عنوان مدیر برمی‌گرداند**. این جدی‌ترین خطر کل فاز است. الگو:

  ```ts
  where: { email: { equals, mode: 'insensitive' }, roles: { some: {} } }
  ```

- [x] P1.8 `src/lib/install.ts`: ساخت مالک اصلی

  **شواهد:** `tx.user.create` با `isCustomer: false` و
  `roles: { create: { roleId: 'owner' } }` در همان statement، و
  `tx.user.count({ where: { NOT: { isCustomer: true } } })`.
  `install-state.ts:159` هم همان تغییر را گرفت — بدون آن یک فروشگاه با هزار
  مشتری و صفر مدیر خودش را «نصب‌شده» می‌دید.
  تست: `install.test.ts` اکنون `isCustomer` و `roles` را assert می‌کند.

  `tx.owner.create` → `tx.user.create` با `isCustomer: false` و
  `roles: { create: { roleId: 'owner' } }` در همان تراکنش.
  `tx.owner.count()` → `tx.user.count({ where: { roles: { some: {} } } })`.

  **اصلاح مهم:** `install-state.ts:152` هم `owner.count()` دارد. باید
  `user.count({ where: { NOT: { isCustomer: true } } })` شود — وگرنه یک
  فروشگاه با هزار مشتری و صفر مدیر، «نصب‌شده» تشخیص داده می‌شود.

- [ ] P1.9 `scripts/local-db/seed-worst.mjs`: دو کوئری خام

  `delete from "Owner"` → `delete from "UserRole" where "roleId" is not null` +
  `delete from "User" where "isCustomer" = false`.
  `select id from "Owner"` → `select id from "User" where "isCustomer" = false`.

- [ ] P1.10 `2026-12-04-owner-password-reset.sql` **دست‌نخورده بماند**

  **شواهد:** `git diff` روی این فایل خالی است. مهاجرت‌های اعمال‌شده بازنویسی
  نمی‌شوند؛ تاریخ دروغ می‌شود.

- [ ] P1.11 `AuditLog.actorRole` عوض نشود

  مقدار `'admin'` بماند. آن **نوع کنشگر** است نه نقش. اگر به `roles` گره بخورد،
  هر ارتقای نقش، تاریخچهٔ قبلی را بازتفسیر می‌کند.

---

# فاز ۲ — مجوزها

- [x] P2.1 `src/lib/permissions.ts` — ماتریس

  **شواهد:** `SECTIONS` (۱۴ بخش)، `ROLE_MATRIX` (۵ نقش)، `satisfies`،
  `effectiveLevel`، `hasPermission`، `visibleSections`، `highestRank`.
  `tests/unit/lib/permissions.test.ts` — ۲۵ تست. **اعتبارسنجی شد:** `support.orders`
  را از `read` به `write` بردم → دو تست قرمز شد (`combines several roles`,
  `makes support read-only`).
  تست در همان اجرای اول یک باگ واقعی گرفت: `settings: undefined` را در
  `admin` گذاشته بودم که کلیدی با مقدار `undefined` می‌سازد؛ به `adminGrants()`
  با `delete` تبدیل شد.

  ```ts
  export const SECTIONS = ['orders','payments','codes','products','categories',
    'brands','attributes','attribute-groups','banners','users',
    'shipping-methods','tax-rates','payment-providers','settings'] as const

  export type Section = (typeof SECTIONS)[number]
  export type Level = 'read' | 'write'

  /** Role → section → highest level. Absent section = no access at all. */
  export const ROLE_MATRIX: Record<string, Partial<Record<Section, Level>>> = { ... }
  ```

  **تست `permissions.test.ts`:** هر `Role.id` که در `ROLE_MATRIX` نیست، یک
  تست شکست می‌خورد (`Object.keys(ROLE_MATRIX)` با seed SQL یکی باشد).

- [x] P2.2 `requirePermission(req, section, level)`

  **شواهد:** `src/lib/require-permission.ts` — `adminActor()`،
  `requirePermission()`، `forbidden()`. `tests/unit/lib/require-permission.test.ts`
  — ۱۶ تست. **اعتبارسنجی شد:** شرط `isActive` را برداشتم → تست
  «inactive account even with a valid token» قرمز شد.
  یک نکتهٔ مهم: نقش‌ها از **DB** خوانده می‌شوند، نه از توکن — چون توکن فقط
  `sub` و `role: 'admin'|'user'` دارد. هزینه: یک lookup با کلید اصلی در هر
  درخواست محافظت‌شده.

  **fail-closed:** اگر نقش ناشناخته باشد، اگر کاربر هیچ نقشی نداشته باشد، یا
  اگر `roles` خالی برگردد → `403`. **نه** `next()`. این تنها دفاع در برابر
  فراموش‌شدن `adminId` در یکی از ۴۰ روت است.

  **`adminId` حذف نمی‌شود** — تبدیل به wrapper می‌شود که `requirePermission`
  را صدا می‌زند. حذف یک‌باره‌اش ۴۰ نقطه را می‌شکند.

- [ ] P2.3 جایگزینی در ۴۰ روت، **یک commit**

  `grep -rc "adminId(" src/app/api/admin` باید از ۴۰ به صفر برسد.
  `auth/*` (۵ روت) مستثناست — قبل از ورود اجرا می‌شوند.

  **گارد `no-unguarded-admin-route.test.ts`:** هر `route.ts` زیر `api/admin`
  که `requirePermission` ندارد و در `PUBLIC_ADMIN_ROUTES` نیست → شکست.
  **اعتبارسنجی:** یک روت را برگردان به `adminId` → تست باید نام همان فایل را بدهد.

- [ ] P2.4 `src/proxy.ts` **عوض نشود**

  proxy نمی‌تواند ماتریس را چک کند: به DB نیاز دارد و proxy نباید DB بخواند.
  تنها تغییر مجاز در proxy، ست‌کردن `X-USER-ROLES` از توکن نیست — **هیچ**.
  چون توکن نقش را حمل نمی‌کند و حملش یعنی هر تغییر نقش، توکن را کهنه می‌کند.

- [x] P2.5 `User.isActive`

  **شواهد:** `isActive Boolean @default(true)` روی `User` در
  `prisma/schema.prisma` (خط ۳۷)، و در `adminActor` چک می‌شود.

  قفل‌کردن حساب بدون حذف. `Boolean @default(true)`. در `session-user` و
  صفحهٔ ورود چک می‌شود.

---

# فاز ۳ — صفحهٔ لیست

- [ ] P3.1 تغییر نام «مشتریان» → «کاربران»

  کلیدهای `src/message/fa.json` (خط از grep ۱۰ دسامبر):

  | خط | کلید | از | به |
  |---|---|---|---|
  | 138 | `nav.users` | مشتریان | کاربران |
  | 1039 | `adminUsers.backToUsers` | بازگشت به مشتریان | بازگشت به کاربران |
  | 1459 | `adminUsers.detailTitle` | پرونده مشتری | پرونده کاربر |
  | 1431 | `adminUsers.statsCustomers` | مشتریان | **بدون تغییر** — برچسب آمار است |

  **اضافه:** `adminUsers.statsAdmins` («مدیران») — امروز `totalOwners` گرفته
  می‌شود ولی برچسبی برایش نیست.

  **تست:** `users-i18n.test.ts` روی نبودن «مشتریان» زیر `nav.users` و
  `backToUsers` / `detailTitle`.

- [ ] P3.2 یک کوئری، نه دو

  ```ts
  prisma.user.findMany({
    where: { ...searchWhere, ...typeWhere },
    orderBy: buildUserOrderBy(sort, dir),
    skip: (page - 1) * SIZE,
    take: SIZE,
    select: { id, name, email, phone, createdAt, isBanned, isCustomer,
              _count: { select: { orders: true } },
              roles: { select: { role: { select: { id: true, rank: true } } } } },
  })
  ```

  **شواهد:** `explain analyze` روی یک دیتابیس با ۱۰k `User` — `Limit` دارد و
  `Sort` روی کل جدول نیست. امروز `.toSorted()` + `.slice()` در JS است
  (`users/page.tsx:90-100`).

- [ ] P3.3 `SegmentTabs`: همه · مشتری · مدیر · مسدود، با شمارنده

- [ ] P3.4 `StatusBadge`: فعال · مسدود · تأیید‌نشده

- [ ] P3.5 ستون‌ها: تاریخ عضویت، جمع خرید (مشتری)، نقش و آخرین ورود (مدیر)

  **آخرین ورود کجاست؟** هیچ ستون `lastLoginAt` وجود ندارد. افزودنش یک
  مهاجرت جدا و یک `UPDATE` در `startSession` است. **اگر نه، ستون حذف شود** —
  نمایش «آخرین ورود» از `updatedAt` دروغ است.

- [ ] P3.6 منوی ردیف با `DropdownMenu` — عملیات نامجاز **مخفی**، نه غیرفعال

- [ ] P3.7 چک‌باکس + نوار شناور + CSV سمت سرور

  **`ExportCsvButton` آماده نیست.** تنها نسخه در
  `products/components/export-csv-button.tsx` است با مسیر **هاردکد**
  `/api/admin/products/export`. تعمیم = prop برای `endpoint` و `filename`،
  و یک تست که بررسی کند دو صفحه دو مسیر می‌زنند.

  **سهمیه:** خروجی `GET` است و `checkMutationRateLimit` فقط متدهای
  تغییردهنده را می‌گیرد. مسیر جدید باید `consume` صریح داشته باشد.

- [ ] P3.8 دکمهٔ «کاربر جدید» با منوی «مشتری» / «مدیر»

---

# فاز ۴ — جزئیات کاربر

- [ ] P4.1 `AdminPageHeader` با نام، `StatusBadge`، breadcrumb

- [ ] P4.2 `loadUser` — همه‌چیز در یک جا، با `select` صریح

  امروز تمام سفارش‌ها با آیتم و محصول لود می‌شوند. باید فقط شمارش و ۵ سفارش
  آخر باشد. **شواهد:** تعداد ستون‌های `select` در `explain` قبل/بعد.

- [ ] P4.3 تب‌ها: نمای کلی · سفارش‌ها · آدرس‌ها · پرداخت‌ها · نظرات · فعالیت

  `loadUser` امروز `addresses` و `payments` را می‌خواند و **هیچ‌جا نشان
  نمی‌دهد** — دو تب از صفر، نه یک تب موجود.

- [ ] P4.4 «هویت و تماس»: `isEmailVerified` / `isPhoneVerified` با نشان،
  `birthday` شمسی، `referralCode`، اشتراک‌ها

- [ ] P4.5 تب «دسترسی» برای مدیران: انتخاب نقش، پیش‌نمایش ماتریس، **re-auth**

  **re-auth با چه؟** رمز فعلی اگر `passwordHash` دارد؛ در غیر این صورت OTP.
  هر دو مسیر امروز وجود دارند (`/api/admin/auth/password` و `otp/email/*`).

- [ ] P4.6 تب «تاریخچه» از `AuditLog`

---

# فاز ۵ — افزودن

- [ ] P5.1 `POST /api/admin/users` با ویزارد ۳ مرحله‌ای مشتری

- [ ] P5.2 `POST /api/admin/owners` با **دعوت**، نه تعیین رمز

  پیوند یک‌بارمصرف ۳۰ دقیقه‌ای با همان `passwordResetHash` موجود. ادمین
  هرگز رمزی را که مدیر انتخاب می‌کند نمی‌بیند.

- [ ] P5.3 `normalizeIranianMobile` و `toLatinDigits` در فرم و API

  هر دو **موجودند** (`src/lib/address.ts:32`، `src/lib/digits.ts`).

- [ ] P5.4 حداقل یکی از ایمیل/تلفن — `superRefine`، در فرم **و** API

  **باگ فعلی تأیید شد:** `user-form.tsx:25-27` هر سه را `min(1)` می‌خواهد،
  `route.ts:16` هم `z.email()`. مشتری فقط‌تلفن‌دار امروز **اصلاً ذخیره
  نمی‌شود**. این اولین تسکی است که باید تیک بخورد، چون باگ است نه ویژگی.

---

# فاز ۶ — امنیت و نشست‌ها

- [ ] P6.1 لیست نشست‌های فعال — **`BLOCKED`**

  `src/lib/session-store.ts` فقط `revokeSubjectSessions` دارد (یک کلید
  بلوکیست). **هیچ فهرست‌پذیری‌ای از نشست‌ها نیست.** ساختنش یعنی یک ایندکس
  جدید در Redis هنگام `startSession`، پاک‌سازی هنگام انقضا، و یک تصمیم
  دربارهٔ اینکه «این دستگاه» با چه چیزی شناخته شود (JTI، که امروز گردش
  نمی‌کند). این یک تسک مستقل است، نه یک تب.

  **آنچه امروز شدنی است:** «خروج از همه» — `revokeSubjectSessions` موجود است.

- [ ] P6.2 تب «امنیت»: تغییر رمز با رمز فعلی، قدرت رمز، خطای دقیق

  **تأیید شد — موجود است:** `src/lib/password-policy.ts` با
  `PASSWORD_MIN_LENGTH = 12`، `PASSWORD_MAX_LENGTH = 128` و
  `validateNewPassword(password, confirmation)` که `'too_short' | 'too_long' |
  'mismatch'` برمی‌گرداند. این فایل **عمداً import ندارد** تا باندل مرورگر
  binding بومی Argon2 را نکشد — پس در فرم مدیریت هم قابل استفاده است.
  کار باقی‌مانده UI است، نه منطق.

- [ ] P6.3 قانون «آخرین مالک» و «مالک اصلی»

  `InstallationState.primaryOwnerId` — فیلد جدید. تست:
  `last-owner.test.ts` با سه سناریو (تنها مالک، دو مالک، مالک اصلی).

---

# فاز ۷ — ممیزی و تست نهایی

- [ ] P7.1 `recordAudit` در همان تراکنش، برای ۷ کنش

- [ ] P7.2 تست قوانین ایمنی: خود، آخرین مالک، رتبه

- [ ] P7.3 تست ماتریس: هر بخش API یک تست ۴۰۳ برای نقش بی‌مجوز

- [ ] P7.4 `npm run lint` + `tsc -p tsconfig.test.json --noEmit` + پوشش ۱۰۰٪

---

## چیزهایی که این سند عمداً حذف کرده و باید بدانید

| حذف‌شده | چرا |
|---|---|
| «ادغام کاربران تکراری» | با `User.email` یکتا، تکراری فقط با `email = null` ممکن است. با P0.1 معلوم می‌شود چقدر واقعی است؛ قبل از آن طراحی‌اش گمانه‌زنی است. |
| «آخرین ورود» | ستونی وجود ندارد. یا مهاجرت جدا می‌خواهد یا حذف. |
| «لیست نشست‌ها» | زیرساخت ندارد (P6.1). |
| `ColorPicker` | خودتان گفتید لازم نیست. |
| «کنترل در middleware» | `middleware` وجود ندارد؛ `proxy.ts` هست و نباید DB بخواند. |

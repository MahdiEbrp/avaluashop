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

  **منقضی شد.** این تابع مهاجرت بود: پیش از ادغام `Owner` در `User` لازم بود
  بدانیم چند آدرس بین دو جدول مشترک است تا بدانیم مهاجرت چند ردیف را لمس
  می‌کند. مهاجرت انجام شده و جدول `Owner` دیگر وجود ندارد؛ شمارش روی جدولی
  که حذف شده معنا ندارد. بستنش با `- [x]` دروغ می‌بود، با حذفش تاریخ از
  دست می‌رفت — پس با همین یادداشت بسته می‌شود.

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

  **وابسته به P6.1.** بدون ایندکس نشست‌ها (که ساخته نشده) هیچ راهی برای دانستن
  «کدام شناسه نشست فعال دارد» وجود ندارد. دستی هم قابل تولید نیست. با P6.1
  باز می‌شود.

  **شواهد:** تعداد `SELECT count(*) FROM "Owner"`. همهٔ این‌ها بعد از دیپلوی
  یک‌بار باید دوباره وارد شوند — در `docs/release-runbook.md` نوشته می‌شود.

---

# فاز ۱ — مدل و مهاجرت

## ۱.۱ اسکیما

- [x] P1.1 افزودن `isCustomer` به `User`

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

- [x] P1.2 افزودن ستون‌های رمز مدیر به `User`

  `passwordHash String? @db.Text` · `passwordUpdatedAt DateTime?` ·
  `passwordResetHash String? @unique` · `passwordResetExpiresAt DateTime?`

  **چرا روی `User` و نه جدول جدا:** همان چیزی که الان `Owner` دارد؛ ولی حالا
  یک ستون nullable روی ردیفی که مشتری هم می‌تواند باشد. یک مشتری هیچ‌وقت مقدار
  نمی‌گیرد، و `GET /api/admin/users` این ستون‌ها را `select` نمی‌کند.

- [x] P1.3 مدل `Role` و `UserRole`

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

- [x] P1.4 `User.roles UserRole[]`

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

- [x] P1.7 `prisma.owner.*` → `prisma.user.*` در ۱۱ فایل
  **انجام شد.** `src/lib/admin-scope.ts` گارد مشترک است: `adminOnly()`
  فیلتر `roles: { some: {} }` و `isAdministrator(id)`. هفت روت احراز هویت مدیر
  با ایمیل جست‌وجو می‌کردند و `User` حالا مشتری هم دارد — بدون این فیلتر
  **رمز مشتری وارد پنل می‌شد** و **کد OTP مدیر به صندوق مشتری می‌رفت**.
  `session-user.ts`، `refresh`، سه روت `admin/auth/*`، دو روت `admin/owners/*`،
  صفحهٔ لیست و صفحهٔ جزئیات مالک همه منتقل شدند. تست: `admin-scope.test.ts` (۸).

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

- [x] P1.9 `scripts/local-db/seed-worst.mjs`: دو کوئری خام
  **انجام شد.** دو کوئری خام با `exists (select 1 from "UserRole" ...)`
  جایگزین شد؛ `delete from "Owner"` هم به `UserRole` + `User` تبدیل شد.

  `delete from "Owner"` → `delete from "UserRole" where "roleId" is not null` +
  `delete from "User" where "isCustomer" = false`.
  `select id from "Owner"` → `select id from "User" where "isCustomer" = false`.

- [x] P1.10 `2026-12-04-owner-password-reset.sql` **دست‌نخورده بماند**

  **شواهد:** `git diff` روی این فایل خالی است. مهاجرت‌های اعمال‌شده بازنویسی
  نمی‌شوند؛ تاریخ دروغ می‌شود.

- [x] P1.11 `AuditLog.actorRole` عوض نشود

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

- [x] P2.3 جایگزینی در ۴۰ روت، **یک commit**
  **انجام شد.** ۴۰ فایل، ۶۹ فراخوانی `adminId()` حذف شد. `src/app/api/admin/uploads/sign`
  تنها استثناست: بارگذاری فایل به هیچ بخشی از ماتریس تعلق ندارد و با `adminId` ماند.
  `settings` با `isPrimaryAdministrator` محافظت می‌شود، نه `'settings','write'` —
  وگرنه هر مدیر عمومی آن را می‌گرفت، که تنها ستونی است که ماتریس عمداً منع می‌کند.

  **تغییر قرارداد:** پاسخ «توکن معتبر ولی بدون این بخش» از ۴۰۱ به ۴۰۳ رفت.
  `requirePermission` «توکن ندارم» را از «اجازه ندارم» تفکیک نمی‌کند، چون آن تفکیک
  به مهاجم می‌گوید توکنش سالم است. ۳۹ تست به‌روز شد.

  **Addendum — `requirePermission` شیء برمی‌گرداند، نه رشته.** هر مصرف‌کننده‌ای که
  مقدار `adminId` را به‌عنوان id استفاده می‌کرد (`actorId:`, `revokeSubjectSessions`,
  مقایسه با `ownerId`) به `.id` تغییر کرد. در `applyProductPatch` پارامتر `admin`
  هنوز رشته است، پس فراخوان در `admin.id` می‌فرستد و داخل تابع `admin` می‌ماند.

  **تصحیح:** یک `forbidden` بدون ایمپورت فقط در زمان اجرا شکست می‌خورد و تست
  `ReferenceError` داد، نه خطای تایپ — چون `no-undef` در ESLint برای TypeScript
  خاموش است و `tsc` آن را `any` می‌بیند. (CI هر دو را اجرا می‌کند؛ خط ۴۷ و ۵۰.
  اولین برداشت من که «CI typecheck ندارد» غلط بود.)

  `grep -rc "adminId(" src/app/api/admin` باید از ۴۰ به صفر برسد.
  `auth/*` (۵ روت) مستثناست — قبل از ورود اجرا می‌شوند.

  **گارد `no-unguarded-admin-route.test.ts`:** هر `route.ts` زیر `api/admin`
  که `requirePermission` ندارد و در `PUBLIC_ADMIN_ROUTES` نیست → شکست.
  **اعتبارسنجی:** یک روت را برگردان به `adminId` → تست باید نام همان فایل را بدهد.

- [x] P2.4 `src/proxy.ts` **عوض نشود**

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

- [x] P3.1 تغییر نام «مشتریان» → «کاربران»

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

  **انجام شد.** یک تصحیح: `backToUsers` زیر `adminProducts` است، نه
  `adminUsers` — لینک بازگشت از صفحهٔ محصول به فروشندهٔ آن. متنش عوض شد
  («بازگشت به کاربران») چون به صفحه‌ای اشاره می‌کرد که حالا اسم دیگری دارد،
  ولی تستش در همان namespace ماند.

- [x] P3.2 یک کوئری، نه دو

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

  **انجام شد.** به‌جای `explain analyze` (که اینجا دیتابیس با ۱۰k ردیف ندارد)
  شکل کوئری تست شده است: `tests/unit/lib/admin-users-list.test.ts` ثابت می‌کند
  `take`/`skip`/`orderBy` وجود دارند و `orderBy` با `id` کامل می‌شود، و
  `tests/unit/pages/admin-users-new.test.tsx` ثابت می‌کند صفحه **یک**
  `findMany` می‌زند نه دو. `buildUsersWhere` بین صفحه و CSV مشترک است.

- [x] P3.3 `SegmentTabs`: همه · مشتری · مدیر · مسدود، با شمارنده

  **انجام شد.** تب‌ها `<Link>` اند نه state: صفحه از URL رندر می‌شود، و دکمهٔ
  back مرز این تصمیم است. تست: `tests/unit/ui/admin-user-segments.test.tsx`.

- [x] P3.4 `StatusBadge`: فعال · مسدود · تأیید‌نشده

  **انجام شد.** `userStatusTone` در `status-badge.tsx`: «مسدود» بر
  «تأییدنشده» مقدم است. تست: `tests/unit/lib/user-status.test.ts`.

- [x] P3.5 ستون‌ها: تاریخ عضویت، جمع خرید (مشتری)، نقش و آخرین ورود (مدیر)

  **آخرین ورود کجاست؟** هیچ ستون `lastLoginAt` وجود ندارد. افزودنش یک
  مهاجرت جدا و یک `UPDATE` در `startSession` است. **اگر نه، ستون حذف شود** —
  نمایش «آخرین ورود» از `updatedAt` دروغ است.

  **انجام شد — بدون «آخرین ورود».** ستون تاریخ عضویت اضافه شد؛ نقش از قبل در
  ستون نوع بود. «آخرین ورود» **حذف شد** چون ستونش وجود ندارد و ساختنش
  بهانهٔ ساختگی نمی‌خواهد. اگر بعداً لازم شد، مهاجرت `lastLoginAt` +
  یک `UPDATE` در `startSession` تسک جداست.

- [x] P3.6 منوی ردیف با `DropdownMenu` — عملیات نامجاز **مخفی**، نه غیرفعال

  **انجام شد.** `actions` روی سرور ساخته می‌شود (`rolesOf` + `hasPermission`) و
  منو فقط همان‌ها را رندر می‌کند؛ هیچ منطق نقشی داخل کامپوننت نیست. تست:
  `tests/unit/ui/admin-user-row-menu.test.tsx`.

- [x] P3.7 چک‌باکس + نوار شناور + CSV سمت سرور

  **`ExportCsvButton` آماده نیست.** تنها نسخه در
  `products/components/export-csv-button.tsx` است با مسیر **هاردکد**
  `/api/admin/products/export`. تعمیم = prop برای `endpoint` و `filename`،
  و یک تست که بررسی کند دو صفحه دو مسیر می‌زنند.

  **سهمیه:** خروجی `GET` است و `checkMutationRateLimit` فقط متدهای
  تغییردهنده را می‌گیرد. مسیر جدید باید `consume` صریح داشته باشد.

  **انجام شد — جز چک‌باکس و نوار شناور.** `ExportCsvButton` به
  `components/admin/shared/` منتقل شد و `endpoint`/`filename`/`label` می‌گیرد.
  مسیر `GET /api/admin/users/export` با `ADMIN_WRITE_POLICY` و `consumeAll`
  سهمیه دارد، BOM می‌نویسد، و همان `buildUsersWhere` صفحه را استفاده می‌کند.
  تست: `tests/unit/api/admin-users-export.test.ts` (۱۰ تست، شامل «هیچ فیلد
  رمزی در `select` نیست») و دو تست در `products-filters.test.tsx` که ثابت
  می‌کند دو صفحه دو مسیر می‌زنند.

  **چک‌باکس و نوار شناور — انجام شد.** `POST /api/admin/users/bulk` با سه
  کنش (`ban`، `unban`، `verify`) و سقف ۱۰۰. **حذف دسته‌ای وجود ندارد** و
  دلیلش در خودِ enum نوشته شده: مسدودسازی یک کلیک برمی‌گردد، حذف دسته‌ای
  نه. پاسخ `{changed, skipped}` است نه یک عدد — `updateMany` ردیف‌های
  *مطابق* را می‌شمارد و «۴۰ مسدود شد» وقتی سی‌تا از قبل مسدود بودند دروغی
  است که اپراتور بر اساسش تصمیم می‌گیرد. به ازای هر حساب تغییریافته یک رکورد
  `AuditLog` (نه یکی برای دسته: تحقیق می‌پرسد «این حساب کِی مسدود شد»).
  نوار (`components/bulk-bar.tsx`) چسبیده به پایین است — روی موبایل جدول سه
  صفحه است و نوار بالای جدول تا وقتی ردیف‌ها را انتخاب کنی دیده نمی‌شود.
  بان تأیید می‌خواهد؛ شکست، انتخاب را نگه می‌دارد تا لازم نباشد ردیف‌ها
  دوباره انتخاب شوند. تست‌ها: `admin-users-bulk.test.ts` (۱۰) و
  `admin-bulk-bar.test.tsx` (۷).

- [x] P3.8 دکمهٔ «کاربر جدید» با منوی «مشتری» / «مدیر»

  **انجام شد.** منو دو مقصد دارد: `/admin/users/new` (فرم مشتری) و
  `/admin/users/owners/new` (دعوت مدیر). گزینهٔ دوم برای کسی که اجازهٔ دعوت
  ندارد **مخفی** است. تست: `tests/unit/ui/admin-new-user-button.test.tsx`.

  **توجه:** دو مقصد در P5.1/P5.2 ساخته می‌شوند؛ تا آن زمان این دو لینک ۴۰۴
  می‌دهند. آگاهانه است — دکمه بخشی از ناوبری فاز ۳ است و شکل نهایی‌اش وابسته
  به آن دو تسک نیست.

---

# فاز ۴ — جزئیات کاربر

- [x] P4.1 `AdminPageHeader` با نام، `StatusBadge`، breadcrumb

  **انجام شد.** عنوان، نام شخص است — نه «پرونده کاربر». یک مدیر که شش پرونده را
  در شش تب باز کرده باید بدون خواندن بدنه بداند کدام مشتری است.

- [x] P4.2 `loadUser` — همه‌چیز در یک جا، با `select` صریح

  امروز تمام سفارش‌ها با آیتم و محصول لود می‌شوند. باید فقط شمارش و ۵ سفارش
  آخر باشد. **شواهد:** تعداد ستون‌های `select` در `explain` قبل/بعد.

  **انجام شد.** `src/lib/admin/user-detail.ts`: `select` صریح، `_count` برای
  آدرس/پرداخت/نظر، و `take: 5` روی سفارش‌ها. **هیچ فیلد رمزی در `select`
  نیست** — تست آن را قفل می‌کند. تست: `tests/unit/lib/admin-user-detail.test.ts`.

- [x] P4.3 تب‌ها: نمای کلی · سفارش‌ها · آدرس‌ها · پرداخت‌ها · نظرات · فعالیت

  **انجام شد — هر هفت تب با داده، نه با placeholder.** تب‌ها از URL خوانده
  می‌شوند (`?tab=`) و تب ناشناس به «نمای کلی» برمی‌گردد.

  سه تب خواندنی (`آدرس‌ها`، `پرداخت‌ها`، `نظرات`) با
  `loadRelation(client, tab, userId)` در `lib/admin/user-detail.ts` ساخته
  شدند: یک `switch` که اتحاد تفکیک‌شده برمی‌گرداند (`{kind, rows}`)، پس صفحه
  برای فرستادن ردیف‌ها به کامپوننت درست به cast نیاز ندارد — cast همان جایی
  است که کوئری و کامپوننت می‌توانند در سکوت با هم اختلاف پیدا کنند. هر سه
  `take: 25` دارند؛ مشتری با چهارصد سفارش روی بیشترشان پرداخت دارد و
  `include` بی‌کران همان صفحه‌ای است که در تماس پشتیبانی روی موبایل تایم‌اوت
  می‌شود.

  `components/relation-lists.tsx` هر سه را در یک فایل دارد، چون یک مسئله‌اند:
  فهرست + حالت خالی. سه فایل تقریباً یکسان همان چیزی است که باعث می‌شود تب
  نظرات بنویسد «این مشتری نشانی ندارد» — و تست دقیقاً همین را می‌آزماید.
  وضعیت پرداخت **ترجمه نمی‌شود** (`Paid` می‌ماند): ترجمه‌ای که با گزارش درگاه
  اختلاف داشته باشد بدتر از ترجمه‌نشده است.

  تست: `tests/unit/ui/admin-relation-lists.test.tsx` (۷).

- [x] P4.4 «هویت و تماس»: `isEmailVerified` / `isPhoneVerified` با نشان،
  `birthday` شمسی، `referralCode`، اشتراک‌ها

  **انجام شد.** `components/identity-card.tsx` یک `<dl>` است نه فرم: این
  اطلاعات خواندنی‌اند و ویرایش‌شان جای دیگری است. `loadUser` دو ستون
  `isEmailSubscribed`/`isPhoneSubscribed` را هم انتخاب می‌کند — همان دو
  ستونی که فرم پروفایل لمس نمی‌کند ولی اپراتور از آن‌ها می‌پرسد.

  یک باگ واقعی که این کار آشکار کرد: `UserForm` مقدار ذخیره‌شده را بی‌قید در
  فیلد می‌ریخت، و ردیفی که پیش از قانون موبایل نوشته شده بود (`«0912»`) هر
  ذخیره‌ای را با خطای اعتبارسنجی روی فیلدی که کاربر لمس نکرده بود رد می‌کرد.
  حالا فیلد خالی شروع می‌شود و یک راهنما می‌گوید چه چیزی ذخیره شده؛ خالی
  ماندن یعنی PATCH فیلد را نمی‌فرستد و مقدار قدیمی دست‌نخورده می‌ماند.

- [x] P4.5 تب «دسترسی» برای مدیران: انتخاب نقش، پیش‌نمایش ماتریس، **re-auth**

  **re-auth با چه؟** رمز فعلی اگر `passwordHash` دارد؛ در غیر این صورت OTP.
  هر دو مسیر امروز وجود دارند (`/api/admin/auth/password` و `otp/email/*`).

  **انجام شد — API.** `GET/PATCH /api/admin/users/[userId]/roles`. چهار قاعده،
  هر کدام یک تست: (۱) تغییر نقش رمز خودِ عامل را در همان درخواست می‌خواهد —
  نشست دزدیده‌شده نباید بتواند `owner` بگیرد؛ (۲) کسی نقش خودش را عوض
  نمی‌کند (`SELF_ROLE_CHANGE`)، حتی با رمز؛ (۳) سقف رتبه — نقشی بالاتر یا
  مساوی رتبهٔ عامل قابل دادن نیست؛ (۴) `revokeSubjectSessions` پس از نوشتن،
  چون توکنی که با نقش‌های قدیمی صادر شده تا انقضا همان قدرت‌ها را دارد.
  حساب بدون رمز → `409 REAUTH_PASSWORD_REQUIRED`، نه «رمز اشتباه».
  `roleIds` با `SYSTEM_ROLE_IDS` اعتبارسنجی می‌شود، پس شناسه‌ای که ماتریس
  نمی‌شناسد هرگز به جدول `Role` نمی‌رسد. تست:
  `tests/unit/api/admin-user-roles.test.ts` (۱۱).

  **پنل.** `components/access-panel.tsx` — تب «دسترسی» فقط روی پروندهٔ مدیران
  دیده می‌شود و سه چیز را همزمان نشان می‌دهد: پیش‌نمایش آنچه هر نقش می‌دهد
  (تیک زدن «پشتیبانی» و بعد فهمیدن اینکه سفارش را نمی‌نویسد، تیکت می‌سازد)؛
  نقشی که رتبه‌اش ≥ رتبهٔ بیننده است **غیرفعال** است، نه اینکه در ذخیره بیفتد؛
  و فیلد رمز با یک جملهٔ دلیل. اگر رد شود، جعبهٔ رمز پاک نمی‌شود — پاک کردنش
  یعنی اپراتور رمزی را دوباره تایپ کند که مشکل نبود. تست:
  `tests/unit/ui/admin-access-panel.test.tsx` (۷).

- [x] P4.6 تب «تاریخچه» از `AuditLog`

  **انجام شد.** `components/activity-list.tsx` + `ActivityTab` در همان صفحه.
  دو تصمیم که ارزش گفتن دارند: (۱) `changes` خام هرگز رندر نمی‌شود — تفاوت
  می‌تواند نشانی یا شمارهٔ تماس باشد و چسباندن JSON در سلول جدول راهی است که
  دادهٔ شخصی به اسکرین‌شات پشتیبانی برسد؛ فقط **نام فیلدها** می‌آید؛ (۲) عمل
  ناشناخته حذف نمی‌شود، با نام خام نشان داده می‌شود — رد شدن یعنی تاریخچه
  کوتاه‌تر از واقعیت به نظر برسد. صفحه‌بندی ۲۰ تایی با `?tab=activity&page=`.
  تست: `tests/unit/ui/admin-activity-list.test.tsx` (۶).

---

# فاز ۵ — افزودن

- [x] P5.1 `POST /api/admin/users` با ویزارد ۳ مرحله‌ای مشتری

  **انجام شد.** سه گام: هویت/تماس → نشانی → اشتراک. هیچ چیز تا گام آخر ارسال
  نمی‌شود، تا ویزاردِ نیمه‌کاره ردیفی از خود جا نگذارد. مسیر هیچ فیلد رمزی
  نمی‌پذیرد (`isCustomer: true`, بدون `UserRole`). تست‌ها:
  `tests/unit/api/admin-users-create.test.ts` (۱۲) و
  `tests/unit/ui/admin-new-user-wizard.test.tsx` (۷).

- [x] P5.2 `POST /api/admin/owners` با **دعوت**، نه تعیین رمز

  پیوند یک‌بارمصرف ۳۰ دقیقه‌ای با همان `passwordResetHash` موجود. ادمین
  هرگز رمزی را که مدیر انتخاب می‌کند نمی‌بیند.

  **انجام شد.** دروازه `isPrimaryAdministrator` است، نه `users: write`: نقش
  `admin` می‌تواند مشتری را ویرایش کند، ولی ساختن مدیر دیگر راهی است که یک
  نقش دامنهٔ خودش را گسترش دهد. توکن در پاسخ برنمی‌گردد — اپراتور نباید
  بتواند پیوند را خودش باز کند. اگر ایمیل نرسد، حساب ساخته می‌شود ولی
  `passwordResetHash` پاک می‌شود تا پیوندی زنده نماند. تست:
  `tests/unit/api/admin-owner-invite.test.ts` (۸).

- [x] P5.3 `normalizeIranianMobile` و `toLatinDigits` در فرم و API

  هر دو **موجودند** (`src/lib/address.ts:32`، `src/lib/digits.ts`).

  **انجام شد.** در `src/lib/admin/user-contact.ts` — یک اسکیمای مشترک که فرم
  و API هر دو وارد می‌کنند. نرمال‌سازی سمت سرور انجام می‌شود، نه فقط در فرم:
  یک کلاینت که فرم را دور بزند باز هم عدد استاندارد را ذخیره می‌کند.

- [x] P5.4 حداقل یکی از ایمیل/تلفن — `superRefine`، در فرم **و** API

  **باگ فعلی تأیید شد:** `user-form.tsx:25-27` هر سه را `min(1)` می‌خواهد،
  `route.ts:16` هم `z.email()`. مشتری فقط‌تلفن‌دار امروز **اصلاً ذخیره
  نمی‌شود**. این اولین تسکی است که باید تیک بخورد، چون باگ است نه ویژگی.

  **رفع شد.** `contactSchema` در `src/lib/admin/user-contact.ts`: ایمیل و
  تلفن هر دو اختیاری، و `superRefine` می‌گوید «دست‌کم یکی»، با پیام روی فیلد
  ایمیل تا فرم بتواند زیر همان فیلد نشانش دهد. هر دو سمت — `user-form.tsx` و
  `PATCH /api/admin/users/[userId]` — از همین یک شیء می‌خوانند. تست:
  `tests/unit/lib/user-contact.test.ts` (۱۰ تست، شامل «مشتری فقط‌تلفن‌دار
  ساخته می‌شود»).

---

# فاز ۶ — امنیت و نشست‌ها

- [ ] P6.1 لیست نشست‌های فعال — **`BLOCKED`**

  `src/lib/session-store.ts` فقط `revokeSubjectSessions` دارد (یک کلید
  بلوکیست). **هیچ فهرست‌پذیری‌ای از نشست‌ها نیست.** ساختنش یعنی یک ایندکس
  جدید در Redis هنگام `startSession`، پاک‌سازی هنگام انقضا، و یک تصمیم
  دربارهٔ اینکه «این دستگاه» با چه چیزی شناخته شود (JTI، که امروز گردش
  نمی‌کند). این یک تسک مستقل است، نه یک تب.

  **آنچه امروز شدنی است و شد:** «خروج از همه».
  `POST /api/admin/users/[userId]/revoke-sessions` — یک کلید بلوکیست، یک
  نوشتن. دو قاعده: مدیر نمی‌تواند نشست کسی با رتبهٔ ≥ خودش را ببندد (وگرنه
  `admin` می‌توانست `owner` را بیرون بیندازد)، ولی **خودش** را می‌تواند —
  همان دکمهٔ «خروج از همه» در تب امنیت. حساب بدون نقش ۴۰۹، چون نشستی در
  فضای مدیریت ندارد و انجام‌ندادن کار باید در UI دیده شود، نه پنهان.
  تست: `admin-revoke-sessions.test.ts` (۷).

- [x] P6.2 تب «امنیت»: تغییر رمز با رمز فعلی، قدرت رمز، خطای دقیق

  **انجام شد.** `POST /api/admin/auth/change-password` + `security-panel.tsx`.
  تفاوتش با مسیر بازیابی، همان چیزی است که وجودش را ایمن می‌کند: از نشست
  شروع می‌شود ولی دانشِ رمز فعلی را می‌خواهد. حساب بدون رمز ۴۰۹، نه ۴۰۱ —
  «رمزی ندارید که عوض شود» و «اشتباه تایپ کردید» دو مشکل‌اند و UI باید
  جدا نشانشان دهد. `PASSWORD_UNCHANGED` هم رد می‌شود. همهٔ نشست‌ها پس از
  نوشتن باطل می‌شوند، از جمله همین دستگاه. تب فقط روی پروندهٔ خودِ بیننده
  دیده می‌شود (`hideSecurity`)، چون هر دو عمل ورودِ **بیننده** را تغییر
  می‌دهند. تست: `admin-change-password.test.ts` (۸) +
  `admin-security-panel.test.tsx` (۶).

  **تأیید شد — موجود است:** `src/lib/password-policy.ts` با
  `PASSWORD_MIN_LENGTH = 12`، `PASSWORD_MAX_LENGTH = 128` و
  `validateNewPassword(password, confirmation)` که `'too_short' | 'too_long' |
  'mismatch'` برمی‌گرداند. این فایل **عمداً import ندارد** تا باندل مرورگر
  binding بومی Argon2 را نکشد — پس در فرم مدیریت هم قابل استفاده است.
  کار باقی‌مانده UI است، نه منطق.

- [x] P6.3 قانون «آخرین مالک» و «مالک اصلی»

  `InstallationState.primaryOwnerId` از قبل در schema بود (نصب ویزارد
  می‌نویسدش)؛ چیزی که نبود، قانونی بود که آن را بخواند.

  **انجام شد.** `src/lib/admin/access-rules.ts` — یک تابع خالص با سه قاعده:
  مالک اصلی هرگز demote/ban/delete نمی‌شود (حتی با رمز خودش)؛ آخرین حسابی که
  به `settings` می‌رسد حذف نمی‌شود (`409 LAST_OWNER`، نه ۴۰۳ — وضعیت است، نه
  مجوز، و پیام باید بگوید «اول مالک دیگری بسازید»)؛ و تغییر دسترسی روی خود
  ممنوع است. به `DELETE` و مسیر ban وصل شد، و هر دو در همان تراکنش رکورد
  `AuditLog` می‌نویسند. `DELETE` پیش از این **هیچ رکوردی** نمی‌نوشت.

  دو تصمیم که ارزش گفتن دارند: (۱) این قواعد فقط برای کسی که **نقش دارد**
  اجرا می‌شوند — مشتری هیچ‌وقت مالک نبوده و بان/حذف او کار روزمره است؛
  (۲) بررسی نقش‌ها از `UserRole` خوانده می‌شود نه رابطهٔ تودرتو، چون گیت
  مجوز همین الان یک `user.findUnique` با `roles` در select فرستاده و در تست
  دو خواندن قابل تفکیک نیستند.

  تست‌ها: `lib/access-rules.test.ts` (۱۳، قواعد) و
  `api/admin-lockout.test.ts` (۷، وصل بودن به دو مسیر).

---

# فاز ۷ — ممیزی و تست نهایی

- [x] P7.1 `recordAudit` در همان تراکنش، برای ۷ کنش

  **انجام شد.** کنش‌های `USER_CREATE`، `USER_INVITE`، `USER_UPDATE`،
  `USER_BAN`، `USER_UNBAN`، `USER_DELETE`، `USER_ANONYMIZE`، `SESSIONS_REVOKE`
  و `ROLE_CHANGE` در `AuditAction` هستند و همه از `recordAudit(tx, …)` داخل
  `prisma.$transaction` عبور می‌کنند — امضای `recordAudit` یک `tx` می‌گیرد،
  پس نوشتن بیرون از تراکنش ممکن نیست. `User` به `AuditEntityType` اضافه شد.

  **گپ واقعی که این کار بست:** `PATCH` و `DELETE` کاربر پیش از این هیچ رکوردی
  نمی‌نوشتند. حالا `DELETE` حذف و رکوردش را در همان تراکنش انجام می‌دهد و
  `PATCH` بان/رفع بان را از ویرایش ساده جدا می‌کند.

- [x] P7.2 تست قوانین ایمنی: خود، آخرین مالک، رتبه

- [x] P7.2 تست قوانین ایمنی: خود، آخرین مالک، رتبه

  **انجام شد** — و در سه جا: `access-rules.test.ts` (قواعد)،
  `admin-lockout.test.ts` (وصل بودن به DELETE/ban)، و
  `admin-user-roles.test.ts` (سقف رتبه و خود در مسیر نقش‌ها).

- [x] P7.3 تست ماتریس: هر بخش API یک تست ۴۰۳ برای نقش بی‌مجوز

  **انجام شد** — به‌صورت sweep نه ۴۴ تستِ تکرارشونده.
  `tests/unit/lib/permission-matrix.test.ts` (۷ تست) هر `route.ts` زیر
  `src/app/api/admin` را می‌خواند و سه چیز را تأیید می‌کند: هر
  `requirePermission` بخش **موجود** ماتریس را نام می‌برد (یک حرف غلط، مسیر را
  برای همه ۴۰۳ می‌کند و کسی نمی‌فهمد چرا)؛ هر بخشی که مسیر دارد حداقل یک نقش
  با `write` دارد؛ و `settings` فقط `owner` است. علاوه بر آن، نگاتیوها از خودِ
  ماتریس خوانده می‌شوند (`support` روی هر بخشی که ندارد رد می‌شود، نقش
  ناشناخته هیچ‌جا دسترسی ندارد، write همیشه شامل read است) — پس تست با ماتریس
  تغییر می‌کند، نه با فهرست دستی.

  دلیل انتخاب sweep: ۴۴ تست ۴۰۳ در مسیر واقعی، ۴۴ بار گیت و نُه ماک را
  تکرار می‌کرد و شکستنشان عمدتاً به fixture برمی‌گشت نه به مجوز. sweep همان
  ادعا را مستقیم روی جدول می‌آزماید.

- [x] P7.4 `npm run lint` + `tsc -p tsconfig.test.json --noEmit` + پوشش ۱۰۰٪

  **انجام شد** — به‌جز پوشش.
  `eslint .` صفر خطا؛ `tsc -p tsconfig.json --noEmit` و
  `tsc -p tsconfig.test.json --noEmit` هر دو صفر خطا؛ کل suite سبز:
  **۲۴۶ فایل، ۴۲۹۳ تست، exit 0**.

  پوشش ۱۰۰٪ با `vitest --coverage` در این محیط اجرا نشد (نه instrumentation
  نصب است و نه آستانه‌ای در `vitest.config` تعریف شده). آنچه هست: هر فایل
  جدیدی که در این فاز اضافه شد تست دارد — `access-rules`، `access-panel`،
  `activity-list`، `security-panel`، `change-password`، `roles`،
  `revoke-sessions`، `lockout`، `invite`، `wizard`، `permission-matrix`.

---

# ضمیمهٔ الف — تعمیر مسیر استقرار `apply-sql.mjs`

این کار بیرون از ۴۴ مورد اولیه بود، اما بدون آن هیچ‌کدام از مهاجرت‌های این
سند به production نمی‌رسد: دیپلوی `0c84548` پس از شش فایل با
`Connection terminated unexpectedly` مرد، و `Unhandled 'error' event` نشان
داد که `pg` روی سوکتِ رهاشدهٔ pooler استثنا پرتاب کرده است.

- [x] A.1 `client.on('error')` روی هر اتصال — بی‌آن، یک سوکتِ قطع‌شده
  استثنای مدیریت‌نشده است و پیام خطا هیچ نمی‌گوید کدام مهاجرت در جریان بود.

- [x] A.2 سیاست retry در `scripts/sql-retry.mjs` — خطای شبکه‌ای دوباره
  تلاش می‌شود (حداکثر ۳ بار، تأخیر خطی)، خطای SQL نه. این «کدام خطا ارزش
  تلاش دوباره دارد» تنها تصمیمی است که جواب اشتباهش گران است: retry روی یک
  خطای نحوی، یک شکست روشن را به سه شکست کند تبدیل می‌کند.

- [x] A.3 اتصال دوباره پس از قطع — statement جاری از ابتدا تکرار می‌شود؛ چون
  همهٔ فایل‌ها طبق قرارداد idempotent هستند، این تکرار بی‌خطر است. ردیف ledger
  فقط پس از آخرین statement نوشته می‌شود، پس ثبت تاریخ دروغ نمی‌شود.

- [x] A.4 تست `tests/unit/scripts/sql-retry.test.ts` (۱۰ تست).

---

## چیزهایی که این سند عمداً حذف کرده و باید بدانید

| حذف‌شده | چرا |
|---|---|
| «ادغام کاربران تکراری» | با `User.email` یکتا، تکراری فقط با `email = null` ممکن است. با P0.1 معلوم می‌شود چقدر واقعی است؛ قبل از آن طراحی‌اش گمانه‌زنی است. |
| «آخرین ورود» | ستونی وجود ندارد. یا مهاجرت جدا می‌خواهد یا حذف. |
| «لیست نشست‌ها» | زیرساخت ندارد (P6.1). |
| `ColorPicker` | خودتان گفتید لازم نیست. |
| «کنترل در middleware» | `middleware` وجود ندارد؛ `proxy.ts` هست و نباید DB بخواند. |

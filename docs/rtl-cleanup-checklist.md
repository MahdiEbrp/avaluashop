# پاک‌سازی ردّ RTL و توکن‌ها — چک‌لیست اجرا

> **وضعیت:** `- [ ]` انجام‌نشده · `- [x]` انجام‌و‌تأییدشده · `- [ ] BLOCKED: …` ممکن‌نبودن با دلیل
>
> این فهرست از یک ارزیابی استاتیک بیرونی آمده است. یک موردِ آن در بررسی دوباره
> **قبلاً حل‌شده** بود و به‌جای کار دوباره با شاهد تیک خورد (R2.1).
>
> R4 در گزارش بیرونی «قبلاً حل‌شده» انگاشته شده بود. **نبود:** `<YAxis hide>`
> واقعاً در کد بود و محورِ پنهان روی نمودارِ پول یعنی خواننده می‌بیند خط بالا رفت
> و نمی‌بیند چقدر.

## قواعد

هر ردیف فقط با **هر سه** شرط تیک می‌خورد: کد، تست/گارد، و سبزی `lint` +
`typecheck`. زیر هر تیک یک خط «شواهد» با مسیر فایل و نام تست.

## R1 — RTL در دو کامپوننت پایه

- [x] R1.1 `components/admin/ui/select.tsx`: `pl-8`/`pr-2`/`left-2` → منطقی

   **شواهد:** `ps-8`/`pe-2`/`start-2` در `SelectLabel` (خط ۶۹) و `SelectItem`
   (خط ۸۲، ۸۷). تست `rtl-classes.test.ts` سبز.

- [x] R1.2 `components/admin/ui/table.tsx`: `text-left`/`pr-0` → منطقی

   **شواهد:** `text-start` در `TableHead` (خط ۷۵) و `pe-0` در هر دو
   `has-[[role=checkbox]]`. `attributes-table.test.tsx` (۹ تست) سبز — این
   کامپوننت پایهٔ همان جدول است.

- [x] R1.3 گاردی که این کلاس‌ها را در `src/` منع کند

   **شواهد:** `tests/unit/ui/rtl-classes.test.ts` روی
   `src/components/admin/**` و `src/app/admin/(dashboard)/attributes` می‌گردد.
   **اعتبارسنجی شد:** `ps-8` را به `pl-8` برگرداندم → تست با
   `select.tsx:69  pl-8 → ps-` شکست، سپس برگرداندم. `text-left` روی
   `table.tsx` هم همین‌طور گرفت (`table.tsx:75`).
   دامنه عمداً همهٔ `src` نیست: `left-1/2 -translate-x-1/2` وسط‌چینی است و
   `data-[side=left]` رادیکس سمت واقعی صفحه را می‌گوید؛ منعشان گارد را
   دروغگو می‌کرد.

## R2 — `AdminPage` برای همهٔ صفحه‌ها

- [x] R2.1 همهٔ صفحات ادمین زیر یک قالب (`max-w`، پدینگ پایین)

   **شواهد — قبلاً حل شده بود، کار دوباره لازم نداشت.** ارزیابی بیرونی
   «`AdminPage` فقط در ۱ صفحه» دیده بود، ولی جای درستش قالب است نه صفحه:
   `src/app/admin/(dashboard)/shell.tsx:63` → `<AdminPage>{children}</AdminPage>`
   داخل `<main>`، پس هر ۳۸ صفحه ارث می‌برد. کامنت همان‌جا دلیلش را نوشته:
   «سه صفحه هرگز خودشان را نمی‌پیچیدند، پس `max-w` و فاصلهٔ پایین نداشتند.»

- [x] R2.2 حذف `Heading` قدیمی و جایگزینی با `AdminPageHeader`

   **شواهد:** چهار فایل — `orders/[orderId]/page.tsx`،
   `payments/[paymentId]/page.tsx`، `users/[userId]/page.tsx`،
   `brands/[brandId]/components/brand-form.tsx`. فایل
   `components/admin/ui/heading.tsx` حذف شد؛ `src/` صفر ارجاع دارد.
   دو تست (`primitives.test.tsx`، `ui/primitives-extra.test.tsx`) به
   `AdminPageHeader` منتقل شدند → **۴۱/۴۱ سبز**، و
   `admin-pages` + `admin-users-new` → **۷۹/۷۹ سبز**.
   **نکته:** `Heading` یک `h2` بود و `AdminPageHeader` یک `h1`؛ پس هر صفحه
   حالا دقیقاً یک `h1` دارد — همان هدفی که کامنت خود `AdminPageHeader`
   اعلام می‌کند («دقیقاً یک `h1` در هر صفحه»).

## R3 — رنگ‌ها از توکن

- [x] R3.1 `text-red-600`/`text-emerald-*`/`text-amber-*` → `tone-*`

   **شواهد:** `src/components/admin/shared/stats.tsx` — تنها فایلی از ادمین که
   از توکن استفاده نمی‌کرد. هر دو نقشهٔ `toneClasses` و `chipToneClasses` به
   `text-tone-{success,warning,danger}-text` و
   `bg-tone-*/12 text-tone-*-text` رفتند (همان الگوی `badge.tsx` و
   `segment-tabs.tsx`). `grep` روی `src/components/admin` و `src/app/admin`
   صفر مورد ماند.
   تست جدید در `admin-stats.test.tsx` → **۲/۲ سبز** (اعتبارسنجی شد: با
   برگرداندن `bg-emerald-50` تست با `expected null not to be null` شکست).
   `admin-attributes-pages` + `admin-tax-page` → **۸۴/۸۴ سبز**.

- [x] R3.2 گاردی که رنگ معنایی خام را منع کند

   **شواهد:** تست دوم در `rtl-classes.test.ts` → **۲/۲ سبز** (اعتبارسنجی شد:
   `text-emerald-600` در `stats.tsx` → `stats.tsx:22  text-emerald-600 → tone-*`).
   دامنه فقط `src/components/admin`: در `src/components/home/category-grid.tsx`
   یک **پالت تزئینی** شش‌رنگ چرخشی است، نه معنا؛ با چهار توکن یک‌رنگ می‌شد و
   کاشی‌ها از هم بازشناخته نمی‌شدند.

## R4 — محور Y نمودار درآمد

- [x] R4.1 محور با واحد و قالب کوتاه به‌جای `hide`

  **شواهد:** `src/components/admin/dashboard/revenue-chart.tsx` — `hide` برداشته شد،
  `YAxis` با `width={64}`، `tickLine={false}`، `axisLine={false}` و fill
  `hsl(var(--muted-foreground))` (همان رنگ محور X) و `tickFormatter={compactTick}`.
  `compactTick` تابع سطح ماژول است تا ریفرنس پایدار بماند و محور در هر رندر
  remount نشود.
  واحدها از `Intl` می‌آیند، نه از جدول دستی: `src/lib/utils.ts` →
  `compactNumberFormatter` با `notation: 'compact'`, `maximumFractionDigits: 1`.
  تست: `tests/unit/lib/utils.test.ts` → «compacts a chart axis …» (۲۵/۲۵).
  گارد: `tests/unit/ui/rtl-classes.test.ts` → «keeps the vertical axis visible …»
  (۳/۳). سه ادعا مستقلاً گاز گرفتند: برگرداندن `hide`، حذف `tickFormatter`،
  و اینلاین‌کردن فرمتر.

  `revenue-kpi-card.tsx:99` **عمداً دست‌نخورده** ماند: آن `YAxis hide` روی
  sparklineِ درون کارت است (`h-16 w-24`)، نه نمودار اصلی. محورِ روی یک
  sparkline ۲۴۰ پیکسلی نویز است، نه اطلاعات؛ عدد دقیق همان کارت بالای آن
  نوشته شده است.

## R5 — جدول محصولات

- [x] R5.1 مرتب‌سازی ستون‌ها با `aria-sort` و query param

  **شواهد:** `src/lib/admin/product-filters.ts` — `PRODUCT_SORT_KEYS` یک **allowlist**
  است، نه lookup روی رشتهٔ URL؛ چون `orderBy` مستقیم به Prisma می‌رود و
  `?sort=cost` یعنی مرتب‌سازی بر ستونی که جدول هرگز نشان نمی‌دهد. `sort`/`dir`
  به قرارداد URL اضافه شد و `buildProductOrderBy` تنها جایی است که به `orderBy`
  تبدیل می‌شود.
  هدر: `table.tsx` → `SortHeader` با `aria-sort` روی `<th>` (نه روی دکمه؛
  ویژگیِ ستون است) و `ArrowUpDownIcon` برای ستون غیرفعال. ستون‌های «دسته‌بندی» و
  «وضعیت» عمداً غیرقابل‌مرتب‌سازی‌اند: یکی دو رشتهٔ بی‌ربط در دو خط است، دیگری
  بله/خیر.
  CSV export هم همان `buildProductOrderBy` را گرفت — وگرنه فایل با صفحه
  هم‌ترتیب نبود.
  تغییر تب مرتب‌سازی را حفظ می‌کند؛ `hasProductFilters` آن را فیلتر نمی‌شمارد.
  تست: `tests/unit/lib/admin-product-tabs.test.ts` (۱۹/۱۹) و
  `tests/unit/ui/admin-tables.test.tsx` (۲۸/۲۸).

- [x] R5.2 انتخاب چندتایی و نوار عملیات گروهی

  **شواهد:** `products/components/bulk-bar.tsx` (`BulkBar` + `useBulkSelection`) و
  `table-shell.tsx` (تنها جای `fetch`). endpoint جدید
  `src/app/api/admin/products/bulk/route.ts`.
  دو عملیات، عمداً فقط دو: `publish`/`unpublish` — همان‌هایی که یک ستون روی
  `Product` هستند و برای همهٔ ردیف‌ها یک معنا دارند. ویرایش قیمت گروهی ساخته
  **نشد**؛ آن N ویرایش است، نه یک عملیات گروهی.
  شمارش صادق است: `updated` یعنی «واقعاً تغییر کرد»، نه «match شد». `skipped`
  (idهایی که بین کلیک و درخواست حذف شده‌اند) جدا گزارش می‌شود. پاسخ سه‌حالته
  به سه toast جدا نقشه می‌شود.
  سقف ۲۰۰ ردیف، و انتخاب صفحه‌ای نه «همهٔ نتایج».
  تست: `tests/unit/api/admin-products-bulk.test.ts` (۹/۹) و ۴ تست گروهی در
  `admin-tables.test.tsx`. دو ادعا مستقلاً گاز گرفتند: شمردن همه به‌عنوان
  تغییرخورده، و حذف `recordAudit`.

## R6 — موارد ریز

- [ ] BLOCKED: R6.1 حذف fallbackِ `metadataSpecs` در صفحهٔ محصول

  **دلیل:** حذف آن پیش‌شرطِ داده دارد، نه کد. تنها راه اثبات اینکه هیچ محصولی
  دیگر از `metadata` قدیمی رندر نمی‌شود، اجرای
  `npx tsx scripts/migrate-product-metadata.ts --apply` روی پایگاه‌دادهٔ واقعی
  است. در این محیط Postgres در دسترس نیست (`ECONNREFUSED` روی ۵۴۳۲)، Docker
  نصب نیست و `binaries.prisma.sh` هم بلاک است، پس `prisma generate` ممکن نیست.
  حذف fallback بدون اجرای مهاجرت یعنی محصولاتی که هنوز منتقل نشده‌اند
  **مشخصاتشان را کامل از دست می‌دهند** — بدتر از نگه‌داشتن fallback.

  **آماده و اثبات‌شده:** منطق مهاجرت (`scripts/product-metadata-rules.ts`) از
  خود اسکریپت جدا شده و بدون DB تست می‌شود:
  `tests/unit/lib/migrate-product-metadata.test.ts` — در مجموع ۱۴۶/۱۴۶ سبز.
  خود اسکریپت idempotent است و `metadata` را پاک نمی‌کند.

  **قدم بعدی برای اپراتور:** اجرای `--dry-run` (پیش‌فرض)، بررسی گزارش، سپس
  `--apply`، سپس حذف `metadataSpecs` :۷۱ و `legacySpecsFor` :۱۰۶/۱۰۹ در
  `src/app/(store)/(routes)/products/[productId]/page.tsx`. هشدار `console.warn`
  در `legacySpecsFor` شمارشِ «چند محصول هنوز منتقل نشده» را می‌دهد — تا وقتی
  این عدد صفر نشده، حذف fallback نادرست است.

- [x] R6.2 ارقام و ممیز فارسی/عربی در فیلد عددی

  **شواهد:** audit درست دیده بود. `normalizeNumber` در `src/lib/attributes.ts`
  فقط `replace(',', '.')` داشت و ممیز فارسی `٫` (U+066B) را نمی‌شناخت، پس
  «۱۲٫۵» → `NaN` → خطای «عدد نامعتبر» روی فرمی که با کیبورد فارسی پر می‌شود.
  تست موجود فقط `'6,4'` را پوشش می‌داد — یک کامای تولیدشده با کیبورد انگلیسی.
  اکنون `parseDecimal` اول ارقام را لاتین می‌کند (`toLatinDigits`)، بعد
  جداکنندهٔ هزارگان `٬` را حذف و `٫`/`,` را به `.` تبدیل می‌کند؛ و بیش از یک
  ممیز را رد می‌کند تا `12.5.3` به «۱۲ و نیم» تبدیل نشود.
  تست: `tests/unit/lib/attributes.test.ts` → «parses a number typed on a Persian
  keyboard» و «still refuses two decimal points» (۴۸/۴۸). با بازگرداندن کد قبلی
  تست می‌شکند (اثبات شد).

## R7 — بررسی بصری ۳۷۵ / ۷۶۸ / ۱۴۴۰ در دو تم

- [ ] BLOCKED: مشاهدهٔ واقعی صفحه‌ها در مرورگر

  **تلاش دوم (این شاخه) — هر سه مسیر بسته شد:**

  1. **Postgres:** حل شد. `@electric-sql/pglite-socket` یک Postgres واقعی
     (WASM، PostgreSQL 17.5) روی پروتکل شبکه سرو میکند و `pg` به آن وصل
     میشود. یعنی مانع «DB نیست» دیگر وجود ندارد.
  2. **Prisma client:** حل شد. `provider = "prisma-client"` اصلاً engine لازم
     ندارد؛ Prisma 7.10 فقط **وجود** مسیر `schema-engine` را بررسی می‌کند، پس
     یک استاب دو خطی کافی است. با حذف `src/generated/prisma` و تولید دوباره
     اثبات شد.
  3. **مرورگر:** **حل نشد، و در این تصویر قابل حل نیست.** Chromium از npm
     می‌آید (`@sparticuz/chromium`، بدون root در `/tmp/chromium` باز می‌شود)
     ولی با `error while loading shared libraries: libnspr4.so` می‌میرد.
     `libnspr4`/`libnss3` در npm نیستند (بررسی شد: `nspr`، `libnspr4`،
     `nss`، `@napi-rs/nss` — هیچ‌کدام بستهٔ واقعی نیستند)، و
     `deb.debian.org` بلاک است.

  **بدون مرورگر، هر دو مسیر جایگزین هم بسته‌اند:**
  - اسکرین‌شات: نیاز به مرورگر دارد.
  - اندازه‌گیری DOM در jsdom: jsdom هیچ چیدمانی محاسبه نمی‌کند.
    مستقیماً سنجیده شد: یک عنصر با `width: 600px` مقدار
    `offsetWidth = 0` و `scrollWidth = 0` می‌دهد. پس همپوشانی و سرریز
    قابل اندازه‌گیری نیست.

  **تلاشی که انجام شد و نتیجه نداد:** نوشتن آزمونی که CSS تولیدشده را از
  Tailwind بخواند و تعیین کند در هر عرض کدام شاخه فعال است
  (`hidden md:block` در برابر `grid md:hidden`). Tailwind واقعاً
  `@media (width >= 48rem) { .md\:hidden { display: none } }` تولید می‌کند و
  خواندنش ممکن است، ولی تطبیق نامِ escape‌شدهٔ کلاس (`min-\[900px\]\:table-cell`)
  بی‌دلیل شکننده بود و آزمون چند بار به‌جای سنجش، خودش را می‌سنجید. رها شد:
  آزمونی که معلوم نیست چه چیزی را می‌سنجد بدتر از نبودنش است.

  **آنچه از این آیتم باقی می‌ماند و باید با چشم دیده شود:** همپوشانی واقعی،
  شکستن متن، و ستونِ عملِ چسبیده در ۷۶۸. اینها در محیطی با مرورگر دیده
  می‌شوند.

  **دلیل:** این محیط مرورگر ندارد و اپ هم قابل اجرا نیست. زنجیره:
  `prisma generate` ← `binaries.prisma.sh` بلاک است ← `src/generated/prisma`
  ساخته نمی‌شود ← نه `next dev` نه `next build` بالا می‌آید. `tests/e2e.mjs` هم
  به Postgres واقعی نیاز دارد و Postgres و Docker هر دو در دسترس نیستند.

  **اما** بخش بزرگی از آنچه چشم دنبالش بود، ساختاری قابل اثبات است و اثبات شد:

  `tests/unit/ui/tailwind-logical-utilities.test.ts` (۱۷/۱۷) خودِ
  `src/app/globals.css` را با همان Tailwindِ بیلد کامپایل می‌کند و CSS تولیدشده
  را می‌خواند، نه یک جدول فرضی:
  - `ps-2` → `padding-inline-start`، `ms-2` → `margin-inline-start`،
    `start-0` → `inset-inline-start`، `text-start` → `text-align: start`،
    `border-s` → `border-inline-start-*` — یعنی واقعاً آینه می‌شوند.
  - `pl-8` → `padding-left`، `text-left` → `text-align: left` — یعنی واقعاً
    قفل‌شده‌اند؛ همان دلیلی که گاردِ R1 آن‌ها را ممنوع می‌کند.
  - هر کلاس منطقی **نباید** همزمان ویژگی فیزیکی تولید کند (نیمهٔ منفیِ ادعا).

  تم تاریک: هر ۳۹ توکنِ `:root` در `.dark` هم اعلام شده‌اند (و برعکس، صفر
  اختلاف). توکنی که فقط در روشن باشد، در تم تاریک کامپوننت را بی‌رنگ می‌کند و
  `dark:` هم نجاتش نمی‌دهد چون توکن‌ها عمداً خودبسنده‌اند. هر چهار `tone-*` جفت
  `-text` خوانا دارند. با حذف یک توکن از بلوک تاریک، تست دقیقاً همان نام را
  برمی‌گرداند (اثبات شد).

  **آنچه هنوز فقط چشم می‌تواند:** همپوشانی واقعی، شکستن متن، و ستونِ عملِ
  چسبیده در ۷۶۸. این‌ها در `npm run test:e2e` روی محیط با Postgres دیده
  می‌شوند؛ بخش «۱۲. Layout contract» همان‌جا `dir="rtl"` و فونت Baloo را
  می‌سنجد.

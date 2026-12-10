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

- [ ] R5.1 مرتب‌سازی ستون‌ها با `aria-sort` و query param
- [ ] R5.2 انتخاب چندتایی و نوار عملیات گروهی

## R6 — موارد ریز

- [ ] R6.1 T7.2: بدیل `metadataSpecs` در صفحهٔ محصول
- [ ] R6.2 T6.4: تأیید ارقام فارسی/عربی در فیلد عدد

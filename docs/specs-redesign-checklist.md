# بازطراحی «مشخصات محصول» — چک‌لیست اجرا

> **وضعیت:** `- [ ]` انجام‌نشده · `- [x]` انجام‌و‌تأییدشده · `- [ ] BLOCKED: …` ممکن‌نبودن با دلیل

## قواعد این چک‌لیست

هر زیرتسک فقط وقتی تیک می‌خورد که **هر سه** شرط برقرار باشد:

1. **کد** نوشته شده باشد؛
2. **تست** نوشته یا به‌روز شده و پاس شده باشد؛
3. `lint` و `typecheck` و کل تست‌ها سبز باشند.

زیر هر تیک یک خط **شواهد** با مسیر فایل، نام تست و خروجی دستور می‌آید.

### دو تصمیم زیرساختی که قبل از T1 گرفته شد

**۱. migration به معنای `prisma/migrations` ممنوع است.** `AGENTS.md` صریح است:

> The database is managed **only** with `db:push`; there is intentionally no
> `prisma/migrations` folder. Do not run `prisma migrate dev`/`deploy` and do not
> commit a migration.

پس «migration امن طبق الگوی موجود» یعنی:

- تغییر در `prisma/schema.prisma` (منبع حقیقت)، **به‌علاوهٔ**
- یک فایل idempotent در `prisma/sql/YYYY-MM-DD-<slug>.sql` برای هر چیزی که
  `db:push` نمی‌تواند بیان کند (ایندکس، `NULLS NOT DISTINCT`، `CHECK`) — این
  پوشه روی هر دیپلوی اجرا می‌شود و تنها جای constraint دست‌نویس است،
- به‌علاوهٔ یک تست اجرایی با PGlite (`tests/unit/scripts/sql-invariants.test.ts`
  الگو) که فایل را روی داده‌ی کثیف اجرا می‌کند.

هیچ فایل `prisma/migrations/` ساخته نمی‌شود; انجام این کار خودِ قانون ۷ را
نقض می‌کند.

**۲. `NULLS NOT DISTINCT` و ordering دست‌نخورده می‌مانند.** یکتایی
`ProductAttributeValue` و ترتیب موجود در `schema.prisma` تغییر نمی‌کند.

---

## T1 — گروه‌بندی واقعی مشخصات در صفحه‌ی محصول

- [x] T1.1 مدل `AttributeGroup` + `AttributeDefinition.groupId` + migration امن

  **شواهد:** `prisma/schema.prisma` (مدل `AttributeGroup` + `groupId`/`isGlobal`)؛
  `prisma/sql/2026-12-09-attribute-groups.sql`؛
  `tests/unit/scripts/attribute-groups-sql.test.ts` (۴ تست، همه پاس).
  اجرا روی PostgreSQL واقعی: ۴۱ جدول، `AttributeGroup` ساخته شد، دو بار اجرا → یک گروه.

- [x] T1.2 بازنویسی `buildSpecGroups`: گروه واقعی، «سایر مشخصات»، ترتیب، MULTI_SELECT با «، »، حذف گروه خالی

  **شواهد:** `src/lib/attributes.ts` (`collectByDefinition`, `isSelfTitled`,
  `buildSpecGroups`)؛ `tests/unit/lib/attributes.test.ts` («puts every ungrouped
  attribute in one «سایر مشخصات» section» با ۱۲ ویژگی → **یک** جدول، ۱۲ ردیف؛
  «groups by AttributeGroup, ordered by sortOrder»؛ «joins MULTI_SELECT values into
  one row with the Persian comma»؛ «drops hidden and inactive definitions, and
  sections they empty»).

- [x] T1.3 «بله/خیر» و «سایر مشخصات» به `fa.json`

  **شواهد:** `src/message/fa.json` → `pdp.specsOtherGroup`, `pdp.specsYes`,
  `pdp.specsNo`, `pdp.specsMultiSeparator`؛
  `src/app/(store)/(routes)/products/[productId]/page.tsx` دیگر هیچ رشتهٔ فارسی
  هاردکد ندارد (`grep "سایر مشخصات"` فقط یک کامنت برمی‌گرداند).

- [x] T1.4 `TechSpecsTable`: سرتیتر فقط با بیش از یک گروه؛ عنوان و برچسب ردیف هرگز یکسان نباشند

  **شواهد:** `src/components/product/tech-specs-table.tsx` (`showGroupHeadings`)؛
  `tests/unit/digikala/product-components.test.tsx` («drops a section heading when
  the section merely repeats its only row»، «heads sections only when there is
  more than one to tell apart»).

- [x] T1.5 تست: هم‌گروه، بدون گروه، چندانتخابی، بولین، واحد، گروه خالی

  **شواهد:** ۱۴ تست در `tests/unit/lib/attributes.test.ts`؛
  `tests/unit/digikala/product-detail-extra.test.tsx` به‌روزرسانی شد
  (`getAllByText('وزن')` از `≥2` به `toHaveLength(1)`، چون باگ «عنوان = ردیف» رفع شد).
  `npx vitest run --coverage` → **191 فایل / 3478 تست، 100% در چهار معیار، EXIT=0**.

**معیار پذیرش ✅** محصول با ۱۲ مشخصهٔ بدون گروه: **یک** جدول با ۱۲ ردیف (قبلاً ۱۲ جعبه).

## T2 — صفحه‌ی مدیریت ویژگی‌ها در ادمین (`/admin/attributes`)

- [ ] T2.1 صفحه‌ی لیست با `AdminPageHeader`، جستجو، فیلتر، جدول
- [ ] T2.2 ایجاد/ویرایش: نام، نوع، کلید، واحد، گروه، سه سوییچ
- [ ] T2.3 مدیریت گزینه‌ها: افزودن/ویرایش/حذف/ترتیب/رنگ، حذف با `ConfirmDialog`
- [ ] T2.4 حذف ویژگی: آرشیو (`isActive=false`) وقتی مقدار دارد
- [ ] T2.5 مدیریت گروه‌ها (CRUD و ترتیب)
- [ ] T2.6 آیتم nav زیر «کاتالوگ» + پالت فرمان
- [ ] T2.7 اتصال API، پیام فارسی 409/422، toast
- [ ] T2.8 تست API و UI

## T3 — لینک ویژگی به دسته از UI

- [ ] T3.1 فرم دسته: افزودن/حذف/ترتیب/الزامی
- [ ] T3.2 صفحه‌ی ویژگی: بخش «دسته‌ها» با انتخاب چندگانه‌ی جستجودار
- [ ] T3.3 تست ذخیره و بازیابی

## T4 — ارث‌بری از دسته‌ی والد و ویژگی‌های عمومی

- [ ] T4.1 `isGlobal` روی `AttributeDefinition`
- [ ] T4.2 `resolveEffectiveAttributes(categoryIds)` + محافظ حلقه
- [ ] T4.3 استفاده در GET، سرور، کلاینت، فیلترها (یک منطق)
- [ ] T4.4 نشان «از دسته‌ی …» در ویزارد
- [ ] T4.5 تست: ۳ سطح، global، تعارض، دو دسته، حلقه

## T5 — جداکردن «تنوع‌ها» از مرحله‌ی مشخصات

- [ ] T5.1 مرحله‌ی `variants` بین «مشخصات» و «مرور»
- [ ] T5.2 شکستن فایل به ماژول‌های < ۳۰۰ خط
- [ ] T5.3 متن راهنما + هشدار نام تکراری ویژگی/محور
- [ ] T5.4 رفتار و تست‌های موجود بدون تغییر

## T6 — بهبود ورودی‌ها

- [ ] T6.1 پاک‌شدن SINGLE_SELECT / COLOR / BOOLEAN (سه‌حالته)
- [ ] T6.2 جستجو برای گزینه‌های بیش از ۱۲
- [ ] T6.3 تاریخ شمسی، ذخیره‌ی ISO میلادی
- [ ] T6.4 NUMBER: `inputMode`، ارقام فارسی/عربی، واحد
- [ ] T6.5 نشان الزامی، خلاصه‌ی پر‌شدن، شمارش روی استپر
- [ ] T6.6 دسترس‌پذیری

## T7 — یکپارچگی داده

- [ ] T7.1 `scripts/migrate-product-metadata.ts` با `--dry-run`
- [ ] T7.2 حذف/پرچم‌گذاری fallback `metadataSpecs`
- [ ] T7.3 نمایش فقط مقدارهای مؤثر و `isActive`
- [ ] T7.4 «مقدارهای دسته‌های قبلی» در ویزارد
- [ ] T7.5 تست تغییر دسته

## T8 — فیلترهای ویترین

- [ ] T8.1 سایدبار چسبان / Sheet موبایل
- [ ] T8.2 آکاردئون، ۶ مقدار، «بیشتر»، شمارنده، صفرها
- [ ] T8.3 چیپ فیلترهای فعال
- [ ] T8.4 فقط ویژگی‌های مؤثر، سرور-رندر و لینک‌محور
- [ ] T8.5 تست

## T9 — تأیید نهایی

- [ ] T9.1 تست یکپارچه‌ی مسیر کامل
- [ ] T9.2 بررسی ۳۷۵/۷۶۸/۱۴۴۰ در روشن و تیره
- [ ] T9.3 `docs/specs.md`
- [ ] T9.4 lint + typecheck + کل تست‌ها روی کل ریپو

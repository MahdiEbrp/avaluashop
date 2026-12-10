# بازطراحی «مشخصات محصول» — چک‌لیست اجرا

> **وضعیت:** `- [ ]` انجام‌نشده · `- [x]` انجام‌و‌تأییدشده · `- [ ] BLOCKED: …` ممکن‌نبودن با دلیل
>
> **نتیجه:** همهٔ ردیف‌ها (`T1` تا `T9`) تیک خورده‌اند. آخرین اجرای کامل:
> **۲۱۱ فایل / ۳۹۴۶ تست سبز**، پوشش **۱۰۰٪** در هر چهار سنجه،
> `eslint . --max-warnings 0` و هر دو `tsc` سبز.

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

- [x] T2.1 صفحه‌ی لیست با `AdminPageHeader`، جستجو، فیلتر، جدول

   **شواهد:** `src/app/admin/(dashboard)/attributes/page.tsx`،
   `components/filters.tsx` (جستجو، نوع، بخش، وضعیت، ترتیب، پاک‌کردن)،
   `components/table.tsx`، منطق در `src/lib/admin/attributes.ts`.
   تست: `tests/unit/lib/admin-attributes.test.ts` (۲۶ تست)،
   `tests/unit/ui/attributes-table.test.tsx` (۸ تست).

- [x] T2.2 ایجاد/ویرایش: نام، نوع، کلید، واحد، گروه، سه سوییچ

   **شواهد:** `attributes/components/attribute-form.tsx`،
   `attributes/new/page.tsx`، `attributes/[attributeId]/page.tsx`.
   کلید در حالت ویرایش `disabled` است و نوع وقتی `usage > 0` قفل می‌شود، با
   دلیلِ نوشته‌شده زیر فیلد (`typeLockedHint`) نه ۴۰۹ بعد از کلیک.

- [x] T2.3 مدیریت گزینه‌ها: افزودن/ویرایش/حذف/ترتیب/رنگ، حذف با `ConfirmDialog`

   **شواهد:** `attributes/components/option-editor.tsx` (+`OptionDeleteGuard`)،
   `PUT /api/admin/attributes/[attributeId]/options` (تراکنشی، ترتیب = ترتیب آرایه).
   دکمه‌های بالا/پایین با نام دسترس‌پذیرِ موقعیت‌دار («بالا بردن ۲»)،
   `ColorPicker` موجود از PR #121 برای نوع COLOR.
   تست: `tests/unit/ui/attribute-option-editor.test.tsx` (۱۳ تست).

- [x] T2.4 حذف ویژگی: آرشیو (`isActive=false`) وقتی مقدار دارد

   **شواهد:** همان مسیر موجود در `[attributeId]/route.ts` که وقتی `values > 0`
   آرشیو می‌کند؛ فرم پاسخ را می‌خواند و `archivedToast` را نشان می‌دهد.
   تست: `tests/unit/api/admin-attribute-groups.test.ts` (پوشش مسیر گروه‌ها) و
   تست‌های پیشین حذف ویژگی در `admin-catalog-routes.test.ts`.

- [x] T2.5 مدیریت گروه‌ها (CRUD و ترتیب)

   **شواهد:** `attributes/groups/page.tsx`، `groups/components/group-manager.tsx`،
   `src/app/api/admin/attribute-groups/route.ts` و `[groupId]/route.ts`.
   حذف گروه ویژگی‌ها را حذف نمی‌کند: `updateMany({groupId: null})` سپس delete.

- [x] T2.6 آیتم nav زیر «کاتالوگ» + پالت فرمان

   **شواهد:** `src/components/admin/nav-routes.ts` — `{href:'/admin/attributes',
key:'attributes', icon: Shapes}` داخل `groupCatalog`؛ پالت فرمان از همین
   `ADMIN_NAV_ROUTES` می‌خواند پس خودکار اضافه شد.
   تست: `tests/unit/lib/admin-nav-priority.test.ts` (ترتیب + یکتایی آیکون‌ها).

- [x] T2.7 اتصال API، پیام فارسی 409/422، toast

   **شواهد:** `src/lib/admin/attribute-errors.ts` (`attributeErrorKey`,
   `readErrorCode`) — جدول کد→کلید ترجمه؛ ۱۲۷ کلید در `adminAttributes` داخل
   `src/message/fa.json`؛ `src/lib/attribute-groups.ts` (`verifyGroupExists` →
   ۴۲۲ به‌جای ۵۰۰ در کلید خارجیِ ناموجود).
   تست: `tests/unit/lib/attribute-errors.test.ts` (۹ تست).

- [x] T2.8 تست API و UI

   **شواهد:** `tests/unit/api/admin-attribute-groups.test.ts` (۲۴ تست:
   CRUD گروه، ۴۰۹ نام تکراری، ۴۰۹ در مسابقهٔ ایندکس، ۴۲۲ گروه ناموجود،
   PUT گزینه‌ها: ترتیب/حذفِ در حال استفاده/مقدار تکراری)؛
   `tests/unit/ui/attribute-option-editor.test.tsx`؛
   `tests/unit/ui/attributes-table.test.tsx`؛
   `tests/unit/lib/admin-attributes.test.ts`.

## T3 — لینک ویژگی به دسته از UI

- [x] T3.1 فرم دسته: افزودن/حذف/ترتیب/الزامی

   **شواهد:** `src/components/admin/category-attributes-editor.tsx`؛
   سوار‌شده در `src/app/admin/(dashboard)/categories/[categoryId]/page.tsx`؛
   `PUT /api/admin/categories/[categoryId]/attributes` (کل لیست، یک تراکنش،
   ترتیب = ترتیب آرایه). تست: `tests/unit/ui/category-attributes-editor.test.tsx`
   (۹ تست: ترتیب، جابه‌جایی، حذف، سوییچ الزامی، حالت خالی) و ۶ تست API در
   `tests/unit/api/admin-attribute-groups.test.ts`.

- [x] T3.2 صفحه‌ی ویژگی: بخش «دسته‌ها» با انتخاب چندگانه‌ی جستجودار

   **شواهد:** `src/components/admin/attribute-categories-picker.tsx` (Popover +
   جستجو، ارتفاع محدود، `aria-pressed`، مسیر کامل دسته)؛
   `buildCategoryPaths` در `src/lib/category-tree.ts` تا دو «لوازم جانبی» زیر
   والدهای مختلف یکسان دیده نشوند. تست: ۴ تست `buildCategoryPaths` در
   `tests/unit/lib/category-tree.test.ts`.

- [x] T3.3 تست ذخیره و بازیابی

   **شواهد:** تست API «replaces the list in the given order, in one transaction»
   (ترتیب و الزامی)، «never deletes product values when unlinking»
   (unlink هرگز `ProductAttributeValue` را حذف نمی‌کند)، ۴۲۲ برای شناسهٔ تکراری و
   ویژگی ناموجود، ۴۰۴ برای دستهٔ ناموجود.

## T4 — ارث‌بری از دسته‌ی والد و ویژگی‌های عمومی

- [x] T4.1 `isGlobal` روی `AttributeDefinition`

   **شواهد:** `prisma/schema.prisma` (`isGlobal Boolean @default(false)`)،
   پذیرفته‌شده در `attributeDefinitionCreateSchema` و ذخیره در POST/PATCH
   (`src/app/api/admin/attributes/route.ts`, `[attributeId]/route.ts`).

- [x] T4.2 `resolveEffectiveAttributes(categoryIds)` + محافظ حلقه

   **شواهد:** `src/lib/effective-attributes.ts` — `categoryDistances`
   (فاصله = کمینه، محافظ حلقه با `seen`)، `resolveEffectiveAttributes`
   (نزدیک‌ترین دسته برندهٔ `isRequired`/`sortOrder`، globalها، فقط `isActive`).
   تست: `tests/unit/lib/effective-attributes.test.ts` (۲۰ تست).

- [x] T4.3 استفاده در GET، سرور، کلاینت، فیلترها (یک منطق)

   **شواهد (چهار فراخوان، یک پیاده‌سازی):**
   `GET /api/admin/attributes?categoryIds=` → `resolveIdsForCategories`؛
   گیت انتشار → `findMissingRequiredAttributes` در
   `src/lib/product-catalog-sync.ts`؛
   آینهٔ کلاینت → `missingRequiredAttributeNames` در `src/lib/attributes.ts`؛
   فیلترهای فروشگاه → `scopedAttributeIds` در `products/page.tsx`.
   باگ واقعی که رفع شد: `isDefinitionRequired` در ویزارد فیلد الزامیِ ارث‌رسیده را
   نادیده می‌گرفت در حالی که سرور آن را الزامی می‌دانست.

- [x] T4.4 نشان «از دسته‌ی …» در ویزارد

   **شواهد:** `inheritedFrom()` در `step-specs.tsx` + کلید
   `adminProducts.inheritedFromBadge` («از دستهٔ {category}»)؛
   API عنوان دسته را در `categoryLabels` می‌فرستد
   (`categories: { select: { categoryId, isRequired, category: { title } } }`).

- [x] T4.5 تست: ۳ سطح، global، تعارض، دو دسته، حلقه

   **شواهد:** هر پنج حالت در `tests/unit/lib/effective-attributes.test.ts`
   («inherits a root attribute into a third-level product»،
   «adds a global attribute that is linked to nothing»،
   «keeps the nearest category’s isRequired on a conflict»،
   «merges two unrelated categories»، «does not loop on a cycle»)؛
   در سطح گیت: «inherits the parent category’s requirement through the gate»
   در `tests/unit/lib/product-catalog-sync.test.ts` و چهار تست آینهٔ کلاینت در
   `tests/unit/lib/attributes.test.ts`.

## T5 — جداکردن «تنوع‌ها» از مرحله‌ی مشخصات

- [x] T5.1 مرحله‌ی `variants` بین «مشخصات» و «مرور»

   **شواهد:** `wizardSteps` و `stepFields` در
   `.../components/wizard-schema.ts` (`specs: ['attributes']`,
   `variants: ['options','variants']`)؛ `STEP_LABEL_KEYS` و رندر
   `StepVariants` در `product-form.tsx`؛ برچسب «مشخصات محصول» جای
   «مشخصات و تنوع». تست: «puts «تنوع‌ها» between the specs and the review» و
   «moves the variant fields out of the specs step» در
   `tests/unit/ui/step-variants.test.tsx`.

- [x] T5.2 شکستن فایل به ماژول‌های < ۳۰۰ خط

   **شواهد:** `step-specs.tsx` از ۸۳۱ → **۲۹۴** خط؛ و:
   `variant-axes.tsx` ۱۴۱، `variant-matrix.tsx` ۲۰۱،
   `attribute-fields.tsx` ۱۹۸، `step-variants.tsx` ۱۳۲،
   `lib/attribute-form-logic.ts` ۱۱۴ (منطق خالص: `applyDraftPatch`,
   `structureKeyOf` و ویرایش‌های محور). تست: ۱۹ تست جدید در
   `tests/unit/lib/attribute-form-logic.test.ts`.

- [x] T5.3 متن راهنما + هشدار نام تکراری ویژگی/محور

   **شواهد:** `variantsIntro` («ویژگی = توصیف محصول… تنوع = انتخابی که خریدار
   می‌کند و کالای جداگانه (SKU) می‌سازد») در `step-variants.tsx`؛
   `variantsDuplicateAxis` برای دو محور هم‌نام و
   `variantsDuplicateWithSpec` (««{name}» هم ویژگی است و هم محور تنوع») در
   `step-specs.tsx` — چون فقط آن مرحله نام تعریف‌ها را در دست دارد.
   تست: «warns when an axis repeats a spec attribute’s name»،
   «stays quiet when the names differ»، «warns when two axes share a name».

- [x] T5.4 رفتار و تست‌های موجود بدون تغییر

   **شواهد:** همه‌ی رفتارهای پیشین حفظ شد — سقف ترکیب‌ها **پیش از** ساخت ماتریس
   بررسی می‌شود، تغییر متن یک محور `refreshVariantRowValues` را نگه می‌دارد و
   بازسازی فقط با تغییر ساختار رخ می‌دهد. ۳۶ تست قدیمی `step-specs.test.tsx`
   با یک سوئیچ `step` به مرحلهٔ جدید منتقل شد و **همه پاس**؛
   `tests/unit/ui` → **۵۰ فایل / ۷۹۰ تست، همه پاس**.
   `step-review` کارت جدا برای «تنوع‌ها» دارد که به `onEditStep('variants')` می‌رود.

## T6 — بهبود ورودی‌ها

- [x] T6.1 پاک‌شدن SINGLE_SELECT / COLOR / BOOLEAN (سه‌حالته)

   **شواهد:** `toggleSingleOption` و `cycleBoolean` در
   `src/lib/attribute-inputs.ts` — کلیک دوباره روی چیپ انتخاب‌شده مقدار را
   برمی‌دارد و `applyDraftPatch` ردیف خالی را دور می‌ریزد. پیش از این یک
   single-select فقط ست می‌شد و هرگز پاک نمی‌شد، برای همین رنگی که دیگر اعمال
   نبود هنوز «پرشده» حساب می‌شد. تست‌ها: «clears the single select when its chip
   is pressed again»، «clears a boolean answer on a second press» (هر دو در
   `step-specs.test.tsx`).

- [x] T6.2 جستجو برای گزینه‌های بیش از ۱۲

   **شواهد:** `option-chips.tsx` با `OPTION_SEARCH_THRESHOLD = 12` و
   `foldPersian`/`filterOptions`. کادر جستجو فقط بالای آستانه ظاهر می‌شود؛ شمارندهٔ
   «۱ از ۱۳» و پیام «گزینه‌ای با این نام پیدا نشد.» هم هست. `foldPersian` حروف
   عربی/فارسیِ هم‌شکل (ك/ک، ي/ی، آ/ا) و نیم‌فاصله را یکی می‌کند و ارقام را هم
   ASCII می‌کند. تست: `tests/unit/ui/option-chips.test.tsx` — ۲۰ تست.

- [x] T6.3 تاریخ شمسی، ذخیره‌ی ISO میلادی

   **شواهد:** `toJalaliParts`/`fromJalaliParts`/`formatJalaliDate` در
   `src/lib/attribute-inputs.ts` — تقویم از ICU (`en-u-ca-persian-nu-latn`) گرفته
   می‌شود، پس جدول کبیسه لازم نیست و ۳۰ اسفند سال کبیسه (۱۴۰۳) پشتیبانی می‌شود.
   `jalali-date-field.tsx` سه `select` سال/ماه/روز دارد، مقدار نیمه‌تمام را نگه
   می‌دارد (باگ: سال روی فیلد خالی برمی‌گشت و تاریخ هرگز پر نمی‌شد) و بالای کادر
   هم «۱۳ آذر ۱۴۰۵ · 2026-12-04» نشان می‌دهد. تست: ۵۰ تست
   `attribute-inputs.test.ts` (شامل رفت‌وبرگشت ۳۶۵ روز) + ۱۱ تست
   `attribute-controls.test.tsx`.

- [x] T6.4 NUMBER: `inputMode`، ارقام فارسی/عربی، واحد

   **شواهد:** `parseNumberInput`/`formatNumberInput` + `NumberField` در
   `attribute-fields.tsx`: `inputMode="decimal"` و `dir="ltr"` به‌جای
   `type="number"` (که ارقام فارسی را دور می‌ریخت و کادر را خالی می‌گذاشت). واحد با
   `aria-describedby` به کادر وصل است. همین اصلاح در `step-pricing.tsx` و سه
   ستون `variant-matrix.tsx` هم اعمال شد. تست: «accepts a number typed in
   Persian»، «uses a decimal keyboard on a phone»، و «saves a price typed in
   Persian digits» (قیمت ۳۵۰۰۰ در payload).

- [x] T6.5 نشان الزامی، خلاصه‌ی پر‌شدن، شمارش روی استپر

   **شواهد:** `requiredProgress` و «۳ از ۵ مشخصهٔ الزامی پر شده است» در بالای
   مرحله با `aria-live="polite"`، تیک ✓ کنار هر ردیف پرشده (`filledBadge`)، و
   شمارهٔ ردیف در ستون اول ماتریس تنوع‌ها. تست: `requiredProgress` (۴ تست) و
   بخش‌های `step-specs` دربارهٔ شمارش.

- [x] T6.6 دسترس‌پذیری

   **شواهد:** هر کنترل `aria-label` دارد و چیپ‌ها `aria-pressed`؛ تاریخ یک
   `role="group"` با نام ویژگی است و هر سه `select` برچسب دارند؛ جدول ماتریس سرستون
   دارد؛ تیک ✓ با `sr-only` هم خوانده می‌شود؛ شمارندهٔ پر‌شدن `aria-live="polite"`
   است (نه assertive، که هر کلید را قطع می‌کرد). تست:
   «labels every control for a screen reader»، «marks the selected chip for
   assistive tech»، «names the unit as the field's description».

## T7 — یکپارچگی داده

- [x] T7.1 `scripts/migrate-product-metadata.ts` با `--dry-run`

   **شواهد:** `scripts/migrate-product-metadata.ts` + منطق خالص در
   `scripts/product-metadata-rules.ts`، اجرا با
   `npm run db:migrate-metadata` (dry) و `…:apply`. **واقعاً اجرا و تأیید شد**
   روی دیتابیس زنده با یک محصول نمونه: dry-run سه تعریف و سه مقدار را پیش‌بینی
   کرد، apply نوشت، و اجرای دوباره `definitions created 0 / values created 0 /
values already present 3` داد (idempotent). نوع‌ها درست نشستند:
   `جنس [TEXT] text=چرم`، `وزن [NUMBER] num=250`، `ضدآب [BOOLEAN] bool=true`.
   جفت تودرتو (`رنگ‌بندی`) رد شد. تست: ۲۱ تست در
   `tests/unit/lib/migrate-product-metadata.test.ts`.

- [x] T7.2 حذف/پرچم‌گذاری fallback `metadataSpecs`

   **شواهد:** **پرچم‌گذاری، نه حذف** — حذف یعنی محصولی که فقط `metadata` دارد
   مشخصاتش را کامل از دست می‌دهد. `legacySpecsFor()` در
   `(store)/products/[productId]/page.tsx` با `console.warn` نام محصول و تعداد
   ردیف‌ها را گزارش می‌کند تا معلوم شود مهاجرت کدام محصول‌ها را هنوز نگرفته.
   منطق از کامپوننت خارج شد تا بودجهٔ پیچیدگی صفحه حفظ شود.

- [x] T7.3 نمایش فقط مقدارهای مؤثر و `isActive`

   **شواهد:** کوئری PDP حالا `where: { definition: { isActive: true,
showOnProductPage: true } }` دارد — پیش از این یک ویژگی که در پنل خاموش شده
   بود هنوز روی صفحهٔ محصول دیده می‌شد. در سمت ویزارد `resolveEffectiveAttributes`
   از قبل `isActive` را دور می‌ریزد (`!link.attribute.isActive → continue`).

- [x] T7.4 «مقدارهای دسته‌های قبلی» در ویزارد

   **شواهد:** `src/lib/orphan-attribute-drafts.ts` (`orphanDrafts`,
   `draftsToSubmit`, `orphanCount`) و بنر `orphanDraftsNotice` در `step-specs`
   با چک‌باکس «این مقدارها را نگه دار» (پیش‌فرض: نگه دار). تست: ۱۴ تست در
   `tests/unit/lib/orphan-attribute-drafts.test.ts`.

- [x] T7.5 تست تغییر دسته

   **شواهد:** سه تست در `tests/unit/ui/step-specs.test.tsx` زیر
   «StepSpecs — values from a previous category»: نام‌بردن مقدار یتیم، سکوت وقتی
   همه در محدوده‌اند، و حذف یتیم‌ها با برداشتن تیک. رفتار پیش از این: مقدار در
   فرم می‌ماند ولی رندر نمی‌شد و ذخیرهٔ بعدی آن را می‌نوشت — نامرئی در پنل،
   پیدار در فروشگاه.

## T8 — فیلترهای ویترین

- [x] T8.1 سایدبار چسبان / Sheet موبایل

   **شواهد:** `ListingFilters` روی موبایل داخل یک `<details>` بسته (بدون JS —
   `summary` خودش باز/بسته می‌کند) و روی دسکتاپ در `<aside>` چسبان
   (`lg:sticky lg:top-20`) رندر می‌شود، در یک گرید
   `lg:grid-cols-(--grid-listing)`. پیش از این فیلترها بالای گرید بودند و هر
   موبایل تقریباً یک صفحه اسکرول می‌کرد تا محصول‌ها را ببیند.

- [x] T8.2 آکاردئون، ۶ مقدار، «بیشتر»، شمارنده، صفرها

   **شواهد:** هر ویژگی یک `<details open>` است (آکاردئون بدون JS)؛
   `visibleFacetValues` در `src/lib/facet-display.ts` مقدارهای صفر را پنهان
   می‌کند (مگر آنکه خودِ خریدار انتخابش کرده باشد)، انتخاب‌شده‌ها را اول
   می‌آورد، و به ۶ مقدار جمع می‌کند؛ «بیشتر»/«کمتر» با `?facets=key` در URL
   کار می‌کند (`FACET_EXPANDED_PARAM`). شمارندهٔ هر مقدار فارسی است.

- [x] T8.3 چیپ فیلترهای فعال

   **شواهد:** `activeFilterChips` → `<ul aria-label="فیلترهای فعال">` با یک چیپ
   «رنگ: مشکی ×» به‌ازای هر انتخاب، هر یک با لینک حذف همان فیلتر
   (`aria-label="حذف فیلتر: …"`).

- [x] T8.4 فقط ویژگی‌های مؤثر، سرور-رندر و لینک‌محور

   **شواهد:** همه‌چیز Server Component است؛ هیچ رویداد کلیکی در فیلترها نیست،
   فقط `<Link>` و `<details>`/`<summary>`. محدوده از `scopedAttributeIds` +
   `resolveEffectiveAttributes` می‌آید (T4)، پس ویژگی‌های ارث‌برده و سراسری هم
   دیده می‌شوند و خاموش‌ها نه.

- [x] T8.5 تست

   **شواهد:** ۲۱ تست `facet-display.test.ts` + ۱۶ تست
   `attribute-facets.test.tsx` + ۱۱ تست `products-facets.test.tsx` (که سه
   ادعای کهنهٔ T4 را هم اصلاح کرد: `categories.some` جای خود را به resolver
   داده بود و تست هنوز شکل قدیمی کوئری را می‌خواست).

## T9 — تأیید نهایی

- [x] T9.1 تست یکپارچه‌ی مسیر کامل

   **شواهد:** `tests/unit/ui/specs-end-to-end.test.tsx` یک ویزارد کامل را از
   گام «پایه» تا ذخیره می‌راند و روی همان بدنه‌ای که `buildPayload` می‌سازد
   ادعا می‌کند: ویژگی الزامی (`def-material`، متن «شیشه») و ویژگی رنگی
   (`def-color`، گزینهٔ `opt-black`) هر دو در `attributeValues` می‌رسند،
   `categoryIds` و `brandId` درست‌اند، و ۶ دکمهٔ «ویرایش» در گام بازبینی دیده
   می‌شود. تست دوم نشان می‌دهد ویژگی الزامیِ خالی **گام را قفل نمی‌کند** —
   همان‌طور که هست: دروازه سمت سرور است (422 → `missingRequiredToast` +
   `jumpTo('specs')`)، نه در `handleNext`. در همین مسیر یک نقص دسترس‌پذیری
   واقعی پیدا و رفع شد: `<Checkbox>` رادیکس در `step-organization.tsx` داخل
   `<label>` نام دسترس‌پذیر نمی‌گرفت و اکنون `aria-label={category.title}` دارد.

- [x] T9.2 بررسی ۳۷۵/۷۶۸/۱۴۴۰ در روشن و تیره

   **شواهد:** هر شش حالت با Chromium واقعی (headless، از بستهٔ
   `@sparticuz/chromium`) روی `/products` و دادهٔ نمونه رندر و اسکرین‌شات شد.
   نتیجه: در ۱۴۴۰ ستون فیلتر (`lg:block`) دیده می‌شود و در ۳۷۵/۷۶۸ نه
   (`display: none` — پنل جای خود را به `<details>` می‌دهد)؛ در ۳۷۵ هیچ
   سرریز افقی نیست (`scrollWidth === innerWidth`)؛ تیره واقعاً اعمال می‌شود
   (پس‌زمینه `#f5f7fa` → `#0b0e13`). نکتهٔ مهم: تیره **کلاس‌محور** است
   (`.dark` روی `<html>`)، نه `prefers-color-scheme`؛ اسکرین‌شات‌گیری با
   media emulation بی‌صدا شکست می‌خورد و باید کلاس را ست کرد.

- [x] T9.3 `docs/specs.md`

   **شواهد:** هفت بخش — مدل داده، `resolveEffectiveAttributes` به‌عنوان
   تنها منبع حقیقت (با چهار مصرف‌کننده‌اش)، هفت گام ویزارد و سه ناوردایی‌اش،
   `attribute-inputs.ts`، فیلترهای فروشگاه، ایدمپوتنسی مهاجرت، و دروازهٔ
   کیفیت.

- [x] T9.4 lint + typecheck + کل تست‌ها روی کل ریپو

   **شواهد:** `npx eslint . --max-warnings 0` سبز روی کل ریپو، هر دو `tsc`
   (`tsconfig.json` و `tsconfig.test.json`) سبز، و اجرای کامل
   `npx vitest run --coverage`: **۲۱۱ فایل / ۳۹۴۶ تست، همه سبز**، و پوشش
   **۱۰۰٪ در هر چهار سنجه** (خط، تابع، شاخه، دستور) با آستانهٔ ۱۰۰ — بی‌هیچ
   `ERROR: Coverage`. برای رسیدن به این نقطه، هر فایلِ زیر ۱۰۰٪ با تست واقعی
   بسته شد، نه با حذف شرط:

   - `step-pricing.tsx` اصلاً فایل تست نداشت. نوشتنش یک باگ واقعی پیدا کرد:
     سه سوییچ «ویژه/ارسال سریع/فیزیکی» تنها کنترل‌هایی بودند که `disabled`
     را نادیده می‌گرفتند و هنگام ذخیره هم کلیک‌پذیر می‌ماندند.
   - `effective-attributes.ts` (هستهٔ این بازطراحی): پیمایشی که فاصلهٔ
     بزرگ‌ترِ یک پیمایش قبلی را اصلاح می‌کند، شکستن تساوی با `sortOrder`،
     ترتیب نام با collation فارسی، و نگهبان globalِ کهنه.
   - `step-specs.tsx`: `inheritedFrom` هیچ تستی نداشت؛ هر سه پاسخش (نام
     دستهٔ مبدأ، خالی برای global، خالی برای پیوند مستقیم) و حالت «بدون
     برچسب» تثبیت شد.
   - `product-filters.ts`: `parseExpandedFacets` و پارامتر `facets=` بی‌تست
     بودند، از جمله قاعدهٔ «کلیدِ فیلتری که از نتایج حذف شده حفظ می‌شود».
   - `attribute-inputs.ts` / `jalali-date-field.tsx`: حالت تاریخِ نیمه‌کاره
     که باعث می‌شود سال یا ماهِ انتخاب‌شده روی فیلد خالی بماند — همان باگی
     که توضیح خودِ کامپوننت توصیفش می‌کند.
   - سه صفحهٔ ادمین و لیست فروشگاه: سه حالت صفحه‌بندی، ویژگی بدون بخش،
     دستهٔ حذف‌شده، و لیستی که واقعاً محصول دارد (کوئریِ دسته‌جمعی امتیازها،
     که فیکسچرهای خالی هرگز لمسش نمی‌کردند).
   - هر پنج روت API ویژگی‌ها و `lib/admin/attributes.ts` نیز به ۱۰۰٪ رسیدند؛
     `options` هرگز تست POST نداشت (افزودن ته لیست، POST تکراری، ۴۰۴ برای
     تعریف بایگانی‌شده، ۴۰۹ در مسابقهٔ ایندکس یکتا).

   چند نگهبان که **به‌دلیل ساختار داده دست‌نیافتنی‌اند** با توضیح و
   `/* v8 ignore */` علامت خوردند، نه با تستِ ساختگی: دو شاخهٔ
   `sourceCategoryId === null` در `consider` (globalها با `winners.has` از
   این تابع رد می‌شوند)، `?? ''` در `step-specs` (شرط پیش از آن non-empty
   بودن را ثابت کرده)، و `?? []` همان فایل (ردیفی که آن را ندارد در جای
   دیگری از کامپوننت کرش می‌کند).

   در همین مسیر `scripts/.seed2.ts` — یک اسکریپت seed موقت که در گام T7
   اشتباهی کامیت شده بود، هیچ‌جا ارجاعی نداشت و تنها دلیل شکست
   `eslint . --max-warnings 0` بود — حذف شد.

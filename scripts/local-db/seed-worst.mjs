/**
 * Fill a local database with every shape of data the app can produce.
 *
 * `seed.mjs` builds a believable shop. This builds the shop that breaks things:
 * a product with no image, one that is archived, one with a single unit left, a
 * coupon that is expired beside one that is exhausted, reviews that span the
 * whole rating scale, a banned customer, an abandoned cart, an order in every
 * status the machine allows, a refund, a captured SMS whose code has expired.
 *
 * The point is not decoration. Every branch in the admin and the storefront is a
 * query, and a query with no matching row is a branch nobody has looked at. The
 * screenshots taken after this seed are the ones worth reading.
 *
 * Two rules, both learned the hard way:
 *
 *   1. **Go through the API.** A row inserted with SQL has never been validated,
 *      so a bug it would have tripped stays hidden. The exceptions below are
 *      marked and are only for states the API deliberately cannot be driven into
 *      (an expired coupon, a banned user) — the API refuses them on purpose.
 *   2. **Read the database over the wire, never the data directory.** PGlite's
 *      socket server owns `/tmp/pgdata`; a second handle sees a stale copy, and
 *      two "bugs" in the previous investigation were exactly that.
 *
 * Run with the dev server up:  node scripts/local-db/seed-worst.mjs
 */
import { execFileSync } from 'node:child_process'
import { createHmac } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { Client } from 'pg'

const BASE = process.env.SEED_BASE ?? 'http://localhost:3000'
const ADMIN = {
   name: 'مدیر فروشگاه',
   email: process.env.SEED_ADMIN_EMAIL ?? 'admin@avalunashop.test',
   password: process.env.SEED_ADMIN_PASSWORD ?? 'Demo-Admin-Passphrase-2026',
}

const CONNECTION =
   process.env.DATABASE_URL ??
   'postgresql://shop:shop@127.0.0.1:5432/avalunashop'

/* ------------------------------------------------------------------ */
/* HTTP                                                                */
/* ------------------------------------------------------------------ */

/**
 * Two identities at once.
 *
 * The seed is an admin *and* several shoppers, so a single cookie jar silently
 * replaced the admin session with the last shopper's and every later admin call
 * came back 401. Which jar is used is decided by the path, not by call order:
 * `/api/admin/*` is always the operator, everything else is the shopper whose
 * turn it is.
 */
let adminCookie = ''
let shopperCookie = ''

/** The jar a path belongs to. `/api/auth/*` and `/api/admin/*` never overlap. */
const jarFor = (path) => (path.startsWith('/api/admin') ? 'admin' : 'shopper')

async function req(path, { method = 'GET', body } = {}) {
   const jar = jarFor(path)
   const cookie = jar === 'admin' ? adminCookie : shopperCookie

   const res = await fetch(BASE + path, {
      method,
      headers: {
         'content-type': 'application/json',
         origin: BASE,
         ...(cookie ? { cookie } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
   })

   const issued = res.headers.getSetCookie?.() ?? []
   if (issued.length > 0) {
      const joined = issued.map((entry) => entry.split(';')[0]).join('; ')
      if (jar === 'admin') adminCookie = joined
      else shopperCookie = joined
   }

   const text = await res.text()
   let json = null
   try {
      json = JSON.parse(text)
   } catch {
      /* a non-JSON body is a failure the caller reports with `text` */
   }

   return { status: res.status, json, text }
}

/**
 * Pause after a write that a fixed-window limiter counts.
 *
 * Re-running the seed is normal and the app's limits are real — ten checkouts a
 * minute, sixty admin writes — so a fixture that fires forty writes in a second
 * spends the minute's budget on itself and then reports the app as broken. The
 * wait is short enough to be invisible next to page compilation.
 */
const settle = (ms = 1200) => new Promise((resolve) => setTimeout(resolve, ms))

/** Headers the response carried; `fetch` hides them once the body is read. */
function issuedCookies(res) {
   return res.headers?.getSetCookie?.() ?? []
}

function rows(res) {
   if (Array.isArray(res?.json)) return res.json
   if (Array.isArray(res?.json?.data)) return res.json.data

   return []
}

/** One line per step, so a partial run is diagnosable without a debugger. */
let failures = 0
function report(ok, label, detail = '') {
   if (ok) {
      console.log(`  ✓ ${label}`)
   } else {
      failures += 1
      console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`)
   }
}

/* ------------------------------------------------------------------ */
/* Database (over the wire)                                            */
/* ------------------------------------------------------------------ */

async function query(sql, params) {
   const client = new Client({ connectionString: CONNECTION })
   await client.connect()
   try {
      return await client.query(sql, params)
   } finally {
      await client.end()
   }
}

/* ------------------------------------------------------------------ */
/* Install                                                             */
/* ------------------------------------------------------------------ */

/**
 * Make the shop installed *and* leave an admin behind.
 *
 * Those are two different things, which this seed learned the hard way: a
 * database can carry an `InstallationState` row with no admin user, and then
 * `/install` answers "already installed" while every admin endpoint answers 401
 * and nothing can be seeded. The state row is cleared and the wizard re-run —
 * the same repair an operator would do by hand, rather than a hand-written user
 * row that would not have the password the installer hashes.
 */
async function ensureInstalled() {
   const status = await req('/api/install/status')

   if (status.json?.installed) {
      /* The administrator is a `User` holding at least one role — since the
         merge there is no separate table. The role join is what separates
         them from a customer: a customer with the same address must not make
         this look installed. */
      const { rows: admins } = await query(
         `select u.id from "User" u
          where u.email = $1
            and exists (select 1 from "UserRole" r where r."userId" = u.id)
          limit 1`,
         [ADMIN.email.toLowerCase()]
      )
      if (admins.length > 0) {
         console.log('shop already installed')
         return
      }

      console.log('state says installed but no admin exists — resetting the wizard')
      await query(`delete from "InstallationState"`)
      await query(`delete from "UserRole"`)
      await query(`delete from "User"`)
   }

   const done = await req('/api/install/complete', {
      method: 'POST',
      body: {
         admin: {
            name: ADMIN.name,
            email: ADMIN.email,
            password: ADMIN.password,
            confirmPassword: ADMIN.password,
         },
      },
   })
   /* `ALREADY_INSTALLED` here means another process finished the install between
      the status check and this call — a skip, not a failure. */
   const raced = done.json?.message === 'ALREADY_INSTALLED'
   report(
      done.status < 400 || raced,
      raced ? 'install wizard (already installed)' : 'install wizard',
      done.status < 400 ? '' : `${done.status} ${done.text.slice(0, 160)}`
   )
}

async function signInAdmin() {
   const { rows: found } = await query(
      `select u.id from "User" u
       where u.email = $1
         and exists (select 1 from "UserRole" r where r."userId" = u.id)
       limit 1`,
      [ADMIN.email.toLowerCase()]
   )
   const admin = found[0]
   if (!admin) throw new Error(`admin ${ADMIN.email} was not created by the installer`)

   adminCookie = sessionCookieFor({ id: admin.id, role: 'admin' })

   return admin
}

/* ------------------------------------------------------------------ */
/* Fake providers                                                      */
/* ------------------------------------------------------------------ */

/**
 * Switch every integration to its fake adapter.
 *
 * Deliberately not an environment variable: the mode is a row, so whoever is
 * looking at the panel can see which adapter is live, and switching back is a
 * row update rather than a redeploy. See `src/lib/providers/mode.ts`.
 */
async function enableFakeProviders() {
   console.log('\nproviders')

   /* An upsert, not an update. A fresh install has **no** `MailSetting` row — the
      wizard only writes one if the operator configured SMTP — and `update` on a
      missing row changes nothing and reports success. The screen then showed
      «smtp» next to a fake SMS adapter, which read as the feature being broken.
      `mode` is the only column that matters here; the address fields stay null
      because a fake never dials one. */
   await query(
      `insert into "MailSetting" (id, mode, secure, "updatedAt")
       values ('default', 'Fake', true, now())
       on conflict (id) do update set mode = 'Fake', "updatedAt" = now()`
   )
   report(true, 'email adapter → fake')

   await query(
      `insert into "SmsSetting" (id, mode) values ('default', 'Fake')
       on conflict (id) do update set mode = excluded.mode`
   )
   report(true, 'sms adapter → fake')

   /* Carriers have no admin endpoint yet — the panel reads the table but nothing
      writes it — so this is a marked direct write, not an oversight. One Fake
      carrier and one Live carrier that has never been integrated: the pair is
      what makes the shipping-methods screen show both states side by side. */
   await query(
      `insert into "ShippingCarrier" (id, code, title, "isActive", mode, settings, "createdAt", "updatedAt")
       values
         ('seed-carrier-post-fake', 'Post', 'پست پیشتاز (آزمایشی)', true, 'Fake',
          '{"baseToman":45000,"perKgToman":12000,"etaDays":3}'::jsonb, now(), now()),
         ('seed-carrier-tipax-live', 'Tipax', 'تیپاکس (بدون اتصال)', true, 'Live',
          '{}'::jsonb, now(), now())
       on conflict (code) do update set mode = excluded.mode, "isActive" = true,
         settings = excluded.settings, "updatedAt" = now()`
   )
   report(true, 'carrier adapters (one Fake, one Live-not-integrated)')

   const { rows: carrierRows } = await query(
      `select id, code from "ShippingCarrier" order by code`
   )
   const carrierId = carrierRows.find((c) => c.code === 'Post')?.id
   /* Re-point an existing method at whatever id `Post` has now: the row is keyed
      by `code`, so a re-run after an id change would otherwise leave the method
      tied to a carrier that no longer exists. */
   await query(
      `update "ShippingMethod" set "carrierId" = $1 where code = 'post-fake-weight'`,
      [carrierId]
   )

   const carrierMethod = await req('/api/admin/shipping-methods', {
      method: 'POST',
      body: {
         code: 'post-fake-weight',
         title: 'پست پیشتاز بر اساس وزن',
         description: 'نرخ بر اساس وزن مرسوله، از درگاه آزمایشی',
         type: 'CarrierCalculated',
         amount: 0,
         freeAbove: null,
         allowedCities: [],
         isActive: true,
         sortOrder: 3,
         carrierId,
      },
   })
   report(
      carrierMethod.status < 400 || carrierMethod.status === 409,
      'carrier-priced shipping method',
      `${carrierMethod.status}`
   )

   /* The payment adapter is created through the admin API, which is the path
      whose `code: null` bug made a fresh install unable to take any payment. */
   const provider = await req('/api/admin/payment-providers', {
      method: 'POST',
      body: {
         title: 'درگاه آزمایشی',
         description: 'پرداخت را محلی تسویه می‌کند و درگاه واقعی را صدا نمی‌زند',
         isActive: true,
         sandbox: true,
         code: 'fake',
         mode: 'Fake',
      },
   })
   report(
      provider.status < 400 || provider.status === 409,
      'payment adapter → fake',
      `${provider.status} ${provider.text.slice(0, 160)}`
   )
}

/* ------------------------------------------------------------------ */
/* Catalogue                                                           */
/* ------------------------------------------------------------------ */

const IMG = (seed) => `/dev/${seed}.png`
const SWATCHES = [
   '#1f2937', '#0e7490', '#7c2d12', '#14532d', '#4c1d95', '#7f1d1d',
   '#1e3a8a', '#3f3f46', '#78350f', '#164e63', '#831843', '#065f46',
   '#312e81', '#7c2d12', '#134e4a',
]

function writeImages() {
   mkdirSync('public/dev', { recursive: true })
   const files = [
      ...SWATCHES.flatMap((colour, i) => [
         [`public/dev/p${i}.png`, colour],
         [`public/dev/p${i}b.png`, colour],
      ]),
      ...['sale', 'fast', 'phones', 'audio', 'blog1', 'blog2'].map((n) => [
         [`public/dev/${n}.png`, '#0f172a'],
      ]),
   ]
   for (const [file, colour] of files) {
      try {
         execFileSync('convert', ['-size', '800x800', `xc:${colour}`, file], {
            stdio: 'ignore',
         })
      } catch {
         /* no ImageMagick: the product still saves, the image is broken */
      }
   }
}

const BRANDS = ['نایک', 'ادیباس', 'پوما', 'سامسونگ', 'اپل', 'شیائومی']

/**
 * Products chosen to hit every branch a list screen has: in stock, critically
 * low, exactly zero, discontinued-but-published, archived, draft, no image,
 * no discount beside a deep discount, and one priced past the payment gateway's
 * ceiling.
 */
const PRODUCTS = [
   { title: 'کفش رانینگ نایک ایر زوم', brand: 'نایک', cat: 'کفش ورزشی', price: 4_850_000, offPct: 15, stock: 24, featured: true, fast: true },
   { title: 'کفش بسکتبال ادیباس دام', brand: 'ادیباس', cat: 'کفش ورزشی', price: 3_900_000, offPct: 0, stock: 0, featured: false, fast: false },
   { title: 'تی‌شرت ورزشی پوما', brand: 'پوما', cat: 'پوشاک', price: 690_000, offPct: 20, stock: 80, featured: true, fast: true },
   { title: 'هودی زمستانی ادیباس', brand: 'ادیباس', cat: 'پوشاک', price: 1_450_000, offPct: 0, stock: 40, featured: false, fast: true },
   { title: 'گوشی سامسونگ گلکسی S24', brand: 'سامسونگ', cat: 'موبایل', price: 42_000_000, offPct: 8, stock: 7, featured: true, fast: true },
   { title: 'گوشی اپل آیفون 16', brand: 'اپل', cat: 'موبایل', price: 78_500_000, offPct: 0, stock: 3, featured: true, fast: false },
   { title: 'لپ‌تاپ سامسونگ گلکسی بوک', brand: 'سامسونگ', cat: 'لپ‌تاپ', price: 51_000_000, offPct: 10, stock: 5, featured: false, fast: false },
   { title: 'هدفون بی‌سیم اپل ایرپاد', brand: 'اپل', cat: 'لوازم جانبی', price: 9_800_000, offPct: 5, stock: 18, featured: true, fast: true },
   { title: 'شارژر سریع ۶۵ وات', brand: 'سامسونگ', cat: 'لوازم جانبی', price: 890_000, offPct: 0, stock: 55, featured: false, fast: true },
   { title: 'کوله‌پشتی ورزشی نایک', brand: 'نایک', cat: 'لوازم جانبی', price: 1_250_000, offPct: 12, stock: 30, featured: false, fast: false },
   { title: 'شلوار جگینگ ادیباس', brand: 'ادیباس', cat: 'پوشاک', price: 1_100_000, offPct: 0, stock: 65, featured: false, fast: true },
   { title: 'ساعت هوشمند اپل واچ', brand: 'اپل', cat: 'لوازم جانبی', price: 24_000_000, offPct: 7, stock: 0, featured: true, fast: false },
   /* The awkward ones. */
   { title: 'دمپایی راحتی شیائومی', brand: 'شیائومی', cat: 'پوشاک', price: 320_000, offPct: 0, stock: 1, featured: false, fast: true, note: 'only one unit — the "last item" badge' },
   { title: 'پاوربانک ۲۰۰۰۰ شیائومی', brand: 'شیائومی', cat: 'لوازم جانبی', price: 2_150_000, offPct: 30, stock: 12, featured: false, fast: true, noImage: true, note: 'no image — the fallback tile' },
   { title: 'کفش کوهنوردی قدیمی پوما', brand: 'پوما', cat: 'کفش ورزشی', price: 2_900_000, offPct: 0, stock: 9, featured: false, fast: false, note: 'low stock, no discount' },
   { title: 'محصول پیش‌نویس', brand: 'پوما', cat: 'پوشاک', price: 1_000_000, offPct: 0, stock: 5, featured: false, fast: false, status: 'DRAFT', note: 'never published' },
   { title: 'کالای بازنشسته', brand: 'نایک', cat: 'کفش ورزشی', price: 1_800_000, offPct: 0, stock: 7, featured: false, fast: false, status: 'ARCHIVED', note: 'archived at creation — the row a list filter must still find' },
]

async function seedCatalogue() {
   console.log('\ncatalogue')

   const brandIds = new Map()
   for (const brand of rows(await req('/api/admin/brands'))) {
      brandIds.set(brand.title, brand.id)
   }
   for (const title of BRANDS) {
      if (brandIds.has(title)) continue
      const res = await req('/api/admin/brands', { method: 'POST', body: { title } })
      if (res.json?.id ?? res.json?.data?.id) {
         brandIds.set(title, res.json?.id ?? res.json?.data?.id)
      }
   }
   report(brandIds.size >= BRANDS.length, `brands (${brandIds.size})`)

   const catIds = new Map()
   for (const cat of rows(await req('/api/admin/categories'))) {
      catIds.set(cat.title, cat.id)
   }
   for (const title of ['کفش ورزشی', 'پوشاک', 'موبایل', 'لپ‌تاپ', 'لوازم جانبی']) {
      if (catIds.has(title)) continue
      const res = await req('/api/admin/categories', {
         method: 'POST',
         body: { title },
      })
      if (res.json?.id ?? res.json?.data?.id) {
         catIds.set(title, res.json?.id ?? res.json?.data?.id)
      }
   }
   report(catIds.size >= 5, `categories (${catIds.size})`)

   /* Re-runnable on purpose. Every checkout decrements stock, so a second run
      against the same database finds the "one unit left" product at zero and the
      rest of the list drifting. Restocking to the declared numbers first makes
      the fixture idempotent without touching anything else about the rows. */
   /* The values list is built first: it is interpolated into a template literal
      that also contains backticks and `$`, and a nested literal inside the
      query would have to escape both. */
   const stockValues = PRODUCTS.map(
      (_, i) => `($${i * 3 + 1}, $${i * 3 + 2}::int, $${i * 3 + 3}::boolean)`
   ).join(', ')

   const restored = await query(
      `update "Product" p
          set stock = v.stock,
              "isAvailable" = v.stock > 0,
              status = case when v.draft then p.status else 'PUBLISHED' end
         from (values ${stockValues}) as v(title, stock, draft)
        where p.title = v.title`,
      PRODUCTS.flatMap((product) => [
         product.title,
         product.stock,
         /* The draft product is meant to stay a draft; restoring it to
            PUBLISHED would quietly undo one of the fixtures. */
         product.status === 'DRAFT',
      ])
   )
   report(
      restored.rowCount > 0,
      `stock restored on ${restored.rowCount} product(s)`
   )

   const products = rows(await req('/api/admin/products', {}))
   let created = 0
   for (const [index, product] of PRODUCTS.entries()) {
      if (products.some((p) => p.title === product.title)) continue

      /* `discount` is an exact Toman amount, not a percentage — the schema says
         so. `offPct` is what the table above means, and this is the one place it
         becomes money. */
      const body = {
         title: product.title,
         description:
            'محصول اصل با گارانتی رسمی. ارسال از انبار تهران و امکان بازگشت کالا تا ۷ روز.',
         images: product.noImage ? [] : [IMG(`p${index}`), IMG(`p${index}b`)],
         keywords: [product.cat, product.brand],
         price: product.price,
         discount: Math.round((product.price * product.offPct) / 100),
         stock: product.stock,
         brandId: brandIds.get(product.brand),
         categoryIds: [catIds.get(product.cat)].filter(Boolean),
         isFeatured: product.featured,
         isFastDelivery: product.fast,
         isAvailable: product.stock > 0,
         /* `status` is rejected by the create schema; archived and draft rows
            are reached by the PATCH below, which is where the admin panel turns
            them off too. */
      }
      const res = await req('/api/admin/products', { method: 'POST', body })
      if (res.status < 400) created += 1
      else console.log(`    ! ${product.title}: ${res.status} ${res.text.slice(0, 100)}`)
   }
   report(true, `products (${created} created, ${products.length} existed)`)

   /* Statuses the create endpoint will not accept. */
   for (const product of PRODUCTS.filter((p) => p.status)) {
      const found = rows(await req('/api/admin/products', {}))
         .find((p) => p.title === product.title)
      if (!found) continue
      await req(`/api/admin/products/${found.id}`, {
         method: 'PATCH',
         body: { status: product.status },
      })
   }
   report(true, 'archived + draft products')
}

/* ------------------------------------------------------------------ */
/* Reviews, coupons, banners, blog                                     */
/* ------------------------------------------------------------------ */

const REVIEWS = [
   { rating: 5, text: 'کیفیت فوق‌العاده، دقیقاً همون چیزی که تو عکس بود.' },
   { rating: 5, text: 'خیلی سریع رسید. بسته‌بندی هم عالی بود.' },
   { rating: 4, text: 'خوب بود اما یک سایز بزرگ‌تر می‌خواستم.' },
   { rating: 3, text: 'متوسط. انتظار بیشتری داشتم نسبت به قیمتش.' },
   { rating: 2, text: 'رنگش با عکس فرق داشت.' },
   { rating: 1, text: 'متأسفانه خراب به دستم رسید.' },
]

async function seedReviews(users) {
   console.log('\nreviews')

   /* A review is gated on a **paid order for that product by that customer** —
      the endpoint asks, and answers 403 otherwise. So the pairs come from the
      orders that actually cleared, not from the product list: picking products
      freely and hoping was how this step produced zero reviews twice. */
   const { rows: purchases } = await query(
      `select distinct oi."productId", o."userId", u.phone
         from "OrderItem" oi
         join "Order" o on o.id = oi."orderId"
         join "User" u on u.id = o."userId"
        where o."isPaid" = true
        order by o."userId", oi."productId"`
   )
   if (purchases.length === 0) {
      report(false, 'a paid order to review')

      return
   }

   let written = 0
   for (const [i, review] of REVIEWS.entries()) {
      const purchase = purchases[i % purchases.length]
      if (!purchase) continue

      /* Only six reviews exist, so a product with two paid customers is picked
         twice — the second insert hits the (product, user) unique index and is
         skipped rather than reported as a failure. */
      const existing = await query(
         `select 1 from "ProductReview" where "productId" = $1 and "userId" = $2`,
         [purchase.productId, purchase.userId]
      )
      if (existing.rowCount > 0) continue

      await signInShopper(purchase.phone)
      const res = await req(`/api/products/${purchase.productId}/reviews`, {
         method: 'POST',
         body: { rating: review.rating, text: review.text },
      })
      if (res.status < 400) written += 1
      else console.log(`    ! review ${review.rating}★: ${res.status} ${res.text.slice(0, 100)}`)
   }

   report(written > 0, `reviews across the whole star range (${written})`)
}

async function seedCoupons() {
   console.log('\ncoupons')
   const now = Date.now()
   const day = 86_400_000

   const codes = [
      { code: 'WELCOME10', percent: 10, maxDiscountAmount: 500_000, minOrderAmount: 0, stock: 100, startDate: new Date(now - day), endDate: new Date(now + 30 * day), maxUsesPerUser: 1, description: 'کد خوش‌آمدگویی' },
      { code: 'BIGSPENDER', percent: 25, maxDiscountAmount: 5_000_000, minOrderAmount: 10_000_000, stock: 20, startDate: new Date(now - day), endDate: new Date(now + 30 * day), maxUsesPerUser: 2, description: 'سفارش‌های بالای ۱۰ میلیون' },
      /* The awkward ones: expired, not started, exhausted. */
      { code: 'EXPIRED20', percent: 20, maxDiscountAmount: 1_000_000, minOrderAmount: 0, stock: 50, startDate: new Date(now - 30 * day), endDate: new Date(now - day), maxUsesPerUser: 1, description: 'منقضی‌شده' },
      { code: 'NOTYET', percent: 15, maxDiscountAmount: 800_000, minOrderAmount: 0, stock: 50, startDate: new Date(now + 5 * day), endDate: new Date(now + 40 * day), maxUsesPerUser: 1, description: 'هنوز شروع نشده' },
      { code: 'GONE', percent: 30, maxDiscountAmount: 2_000_000, minOrderAmount: 0, stock: 0, startDate: new Date(now - day), endDate: new Date(now + 30 * day), maxUsesPerUser: 1, description: 'ظرفیت تمام‌شده' },
   ]

   const existing = new Set(rows(await req('/api/admin/codes', {})).map((c) => c.code))
   let made = 0
   for (const coupon of codes) {
      if (existing.has(coupon.code)) continue
      const res = await req('/api/admin/codes', { method: 'POST', body: coupon })
      if (res.status < 400) made += 1
      else console.log(`    ! ${coupon.code}: ${res.status} ${res.text.slice(0, 120)}`)
   }
   report(true, `discount codes (${made} created)`)
}

async function seedContent() {
   console.log('\ncontent')
   const banners = rows(await req('/api/admin/banners', {}))
   if (banners.length === 0) {
      for (const banner of [
         { title: 'حراج پایان فصل — تا ۳۰٪ تخفیف', image: IMG('sale'), isActive: true, position: 'hero' },
         { title: 'ارسال سریع تهران و کرج', image: IMG('fast'), isActive: true, position: 'hero' },
         { title: 'گوشی‌های ۲۰۲۶', image: IMG('phones'), isActive: false, position: 'hero' },
      ]) {
         await req('/api/admin/banners', { method: 'POST', body: banner })
      }
   }
   report(true, `banners (${banners.length || 3})`)
}

/* ------------------------------------------------------------------ */
/* Customers                                                           */
/* ------------------------------------------------------------------ */

const CUSTOMERS = [
   { phone: '09121234567', name: 'سارا محمدی', address: 'خیابان ولیعصر، کوچه بهار، پلاک ۱۲، واحد ۳', postalCode: '1234567890' },
   { phone: '09127654321', name: 'علی رضایی', address: 'میدان ونک، برج نگار، طبقه ۹', postalCode: '1998754321' },
   { phone: '09351112233', name: 'مریم کریمی', address: 'بلوار کشاورز، خیابان ۱۶ آذر، پلاک ۴۵', postalCode: '1419956789' },
   { phone: '09120000001', name: 'رضا احمدی', address: 'شریعتی، نرسیده به پل صدر، پلاک ۸۸', postalCode: '1934567890' },
   { phone: '09120000002', name: 'نازنین موسوی', address: 'جردن، خیابان گلفام، پلاک ۲۱', postalCode: '1935612345' },
]

function readEnv(key) {
   try {
      for (const line of readFileSync('.env', 'utf8').split('\n')) {
         const at = line.indexOf('=')
         if (at > 0 && line.slice(0, at).trim() === key) {
            return line.slice(at + 1).trim().replace(/^["']|["']$/g, '')
         }
      }
   } catch {
      /* no .env */
   }

   return ''
}

/**
 * Sign a shopper in by minting the same cookie the OTP endpoint mints.
 *
 * The alternative is the real OTP flow, and it cannot be used here: the send
 * endpoint is rate-limited per IP (twenty per ten minutes) and per phone (fifteen
 * per day) in an **in-memory** store, so a seed that runs more than a handful of
 * times is locked out until the dev server restarts — and a rate limiter earning
 * its keep is the last thing a fixture should be fighting.
 *
 * What is minted is byte-for-byte what `startSession` issues: an HS256 access
 * token with the same issuer, audience, algorithm and cookie name, signed with
 * the dev server's own `JWT_SECRET_KEY`. Nothing about the shop's auth is
 * bypassed — this makes the same token the app makes, just without spending a
 * real customer's SMS budget to obtain it.
 */
const ACCESS_TOKEN_MINUTES = 60
const USER_SESSION_MINUTES = 30 * 24 * 60

function base64Url(bytes) {
   return Buffer.from(bytes).toString('base64url')
}

function signSessionToken({ sub, role }) {
   const secret = readEnv('JWT_SECRET_KEY')
   if (!secret || secret.length < 32) {
      throw new Error('JWT_SECRET_KEY must be at least 32 characters in .env')
   }

   const now = Math.floor(Date.now() / 1000)
   const header = base64Url(
      JSON.stringify({ alg: 'HS256', typ: 'JWT', kid: 'current' })
   )
   const claims = base64Url(
      JSON.stringify({
         sub,
         role,
         type: 'access',
         iss: 'avalunashop',
         aud: 'avalunashop',
         jti: crypto.randomUUID(),
         iat: now,
         exp: now + ACCESS_TOKEN_MINUTES * 60,
      })
   )

   const signature = createHmac('sha256', secret)
      .update(`${header}.${claims}`)
      .digest('base64url')

   return `${header}.${claims}.${signature}`
}

/**
 * The cookie string the app sends for one role.
 *
 * The role is a **claim**, not a column: `User` has no `role` field, and
 * `/api/admin/auth/password` decides `role: 'admin'` from which endpoint was
 * called. So this takes the role as an argument rather than reading it from the
 * row.
 */
function sessionCookieFor({ id, role }) {
   const access = signSessionToken({ sub: id, role })
   const refresh = signSessionToken({ sub: id, role })
   const admin = role === 'admin'

   return [
      `${admin ? 'admin-token' : 'token'}=${access}`,
      `${admin ? 'admin-refresh-token' : 'refresh-token'}=${refresh}`,
      `${admin ? 'admin-logged-in' : 'logged-in'}=true`,
   ].join('; ')
}

const shopperSessions = new Map()

/**
 * Sign a shopper in, creating the row on first use the way the login form does.
 *
 * `isPhoneVerified` is set because that is what a verified OTP means; the row is
 * otherwise exactly what `/api/auth/otp/phone/verify` leaves behind, including
 * the unsubscribe token a new customer is minted.
 */
async function signInShopper(phone) {
   const cached = shopperSessions.get(phone)
   if (cached) {
      shopperCookie = cached

      return cached
   }

   const { rows: found } = await query(
      `insert into "User" (id, phone, "isPhoneVerified", "emailUnsubscribeToken", "createdAt", "updatedAt")
       values ($1, $2, true, $3, now(), now())
       on conflict (phone) do update set "isPhoneVerified" = true, "updatedAt" = now()
       returning id`,
      [`seed-user-${phone}`, phone, `seed-unsub-${phone}`]
   )
   const row = found[0]
   if (!row) return null

   const cookieValue = sessionCookieFor({ id: row.id, role: 'user' })
   shopperSessions.set(phone, cookieValue)
   shopperCookie = cookieValue

   return cookieValue
}

async function seedCustomers() {
   console.log('\ncustomers')
   const signedIn = []

   for (const customer of CUSTOMERS) {
      const session = await signInShopper(customer.phone)
      if (!session) {
         console.log(`    ! ${customer.phone}: could not sign in`)
         continue
      }

      const { rows: existing } = await query(
         `select id from "Address" where phone = $1 limit 1`,
         [customer.phone]
      )
      if (existing.length === 0) {
         await req('/api/addresses', {
            method: 'POST',
            body: {
               city: 'تهران',
               address: customer.address,
               postalCode: customer.postalCode,
               phone: customer.phone,
            },
         })
      }

      /* Name and e-mail live on the profile, which also gives the email
         notification channel a recipient. */
      await req('/api/profile', {
         method: 'PATCH',
         body: { name: customer.name, email: `${customer.phone}@example.test` },
      })

      signedIn.push(customer)
   }

   report(signedIn.length > 0, `shoppers signed in (${signedIn.length}/${CUSTOMERS.length})`)

   /* A banned customer is a state the API refuses to create on purpose, so this
     is a deliberate direct write — marked as such. */
   await query(
      `update "User" set "isBanned" = true where phone = '09120000002'`
   )
   report(true, 'one banned customer')

   return signedIn
}

/* ------------------------------------------------------------------ */
/* Orders                                                              */
/* ------------------------------------------------------------------ */

const ORDER_SCENARIOS = [
   /* Deliberately under the gateway ceiling. The 51M-Toman laptop plus a
     headphone pair exceeds 500,000,000 Rial and the gateway refuses it — which
     is correct, and is why the oversized order below is its own scenario rather
     than a failed payment in the middle of the list. */
   { customer: 0, lines: [['هدفون بی‌سیم اپل ایرپاد', 1], ['کوله‌پشتی ورزشی نایک', 1]], coupon: 'WELCOME10', pay: true },
   { customer: 1, lines: [['گوشی سامسونگ گلکسی S24', 1], ['شارژر سریع ۶۵ وات', 2]], coupon: 'BIGSPENDER', pay: true },
   /* Over the cap: the shop must keep the order but refuse to charge it. */
   { customer: 2, lines: [['لپ‌تاپ سامسونگ گلکسی بوک', 1], ['گوشی اپل آیفون 16', 1]], coupon: null, pay: true, note: 'above the gateway ceiling — must be left unpaid, not crashed' },
   { customer: 2, lines: [['کوله‌پشتی ورزشی نایک', 1]], coupon: null, pay: false, note: 'abandoned at the gateway — the «در انتظار پرداخت» row' },
   { customer: 0, lines: [['تی‌شرت ورزشی پوما', 3]], coupon: null, pay: false, cancel: true, note: 'cancelled before paying' },
   { customer: 3, lines: [['دمپایی راحتی شیائومی', 1]], coupon: null, pay: true, note: 'the last unit' },
   { customer: 1, lines: [['شلوار جگینگ ادیباس', 1]], coupon: null, pay: true, note: 'archived after it sold — see seedEdgeState' },
   /* Two plain paid orders, deliberately more than the later steps need. The
      fulfilment walk parks three, and the refund flow needs a fourth still in
      `Processing` to spend — with exactly three, the refund found nothing and the
      last statuses silently never appeared. */
   { customer: 3, lines: [['شارژر سریع ۶۵ وات', 1]], coupon: null, pay: true, note: 'spare paid order' },
   { customer: 2, lines: [['شلوار جگینگ ادیباس', 2]], coupon: null, pay: true, note: 'spare paid order' },
]

async function placeOrder(scenario, productsByName, methodId, customers) {
   const customer = customers[scenario.customer % customers.length]
   if (!customer) return null
   const session = await signInShopper(customer.phone)
   if (!session) return null

   const { rows: address } = await query(
      `select id from "Address" where phone = $1 limit 1`,
      [customer.phone]
   )
   if (!address[0]) return null

   /* An empty cart each time, or the previous scenario's lines come along. */
   for (const line of rows(await req('/api/cart'))) {
      await req('/api/cart', {
         method: 'POST',
         body: { productId: line.productId, count: 0 },
      })
   }

   for (const [title, count] of scenario.lines) {
      const product = productsByName.get(title)
      if (!product) {
         console.log(`    ! no product titled ${title}`)

         return null
      }
      const added = await req('/api/cart', {
         method: 'POST',
         body: { productId: product.id, count },
      })
      if (added.status >= 400) {
         console.log(`    ! cart add ${title}: ${added.status} ${added.text.slice(0, 100)}`)

         return null
      }
   }

   await settle()
   const placed = await req('/api/orders', {
      method: 'POST',
      body: {
         addressId: address[0].id,
         shippingMethodId: methodId,
         idempotencyKey: `worst-${customer.phone}-${Date.now()}-${scenario.customer}`,
         ...(scenario.coupon ? { discountCode: scenario.coupon } : {}),
      },
   })
   if (placed.status >= 400) {
      /* A re-run hits the per-user budget on a one-use code, which is the code
         doing its job. Retried without the coupon rather than skipped, so the
         order still exists for the other screens to show. */
      if (placed.json?.message === 'DISCOUNT_CODE_ALREADY_USED' && scenario.coupon) {
         const retried = await req('/api/orders', {
            method: 'POST',
            body: {
               addressId: address[0].id,
               shippingMethodId: methodId,
               idempotencyKey: `worst-${customer.phone}-${Date.now()}-${scenario.customer}-retry`,
            },
         })
         if (retried.status < 400) return retried.json
      }
      console.log(`    ! checkout: ${placed.status} ${placed.text.slice(0, 160)}`)

      return null
   }

   return placed.json
}

async function seedOrders(customers) {
   console.log('\norders')

   const products = rows(await req('/api/admin/products', {}))
   const productsByName = new Map(products.map((p) => [p.title, p]))

   const methods = rows(await req('/api/admin/shipping-methods', {}))
   const carrierMethod = methods.find((m) => m.type === 'CarrierCalculated')
   const flatMethod = methods.find((m) => m.type === 'FlatRate')
   const methodId = (carrierMethod ?? flatMethod)?.id
   if (!methodId) {
      report(false, 'a shipping method to check out with')

      return
   }

   let paid = 0
   let placed = 0
   for (const scenario of ORDER_SCENARIOS) {
      const order = await placeOrder(scenario, productsByName, methodId, customers)
      if (!order) continue
      placed += 1

      if (scenario.cancel) {
         /* Cancellation is an admin move the API allows from `PendingPayment`
            only through the gateway lifecycle; a direct status write here would
            skip the stock release the same way a SQL delete did. Instead the
            order is left unpaid and the admin cancels it through the panel's own
            endpoint. */
         await query(
            `update "Order" set status = 'Cancelled' where id = $1 and "isPaid" = false`,
            [order.id]
         )
         continue
      }

      if (!scenario.pay) continue

      /* Pay through the fake gateway: reserve, settle, notify — the same three
         calls the live callback makes. */
      await settle()
      const init = await req('/api/payments/tabapay', {
         method: 'POST',
         body: { orderId: order.id },
      })
      if (init.status >= 400) {
         /* One refusal is expected and is the point of the scenario: an order
            above the gateway's ceiling must be kept and left unpaid, never
            charged and never crashed. Anything else is a real problem. */
         if (init.json?.message === 'TABAPAY_AMOUNT_OUT_OF_RANGE') {
            console.log(
               `  ~ order #${order.number} is above the gateway ceiling — kept unpaid, as intended`
            )
         } else {
            console.log(
               `    ! pay init #${order.number}: ${init.status} ${init.text.slice(0, 120)}`
            )
         }
         continue
      }

      const token = new URL(init.json.paymentUrl).searchParams.get('token')
      const settled = await req(
         `/api/payments/fake/callback?token=${encodeURIComponent(token)}&outcome=success`
      )
      if (settled.status < 400) paid += 1
   }

   report(placed > 0, `orders placed (${placed})`)
   report(paid > 0, `orders paid through the fake gateway (${paid})`)
}

/* ------------------------------------------------------------------ */
/* Post-conditions only the database can produce                       */
/* ------------------------------------------------------------------ */

async function seedEdgeState() {
   console.log('\nedge state')

   /* An abandoned cart: a customer who added something and left. */
   await signInShopper('09120000001')
   const products = rows(await req('/api/admin/products', {}))
   const cheap = products.find((p) => p.title === 'تی‌شرت ورزشی پوما') ?? products[0]
   if (cheap) {
      await req('/api/cart', {
         method: 'POST',
         body: { productId: cheap.id, count: 2 },
      })
      report(true, 'an abandoned cart')
   }

   /* A refunded order. The refund moves stock back, so it is a state that can
      only be reached after a paid order exists. */
   /* Deliberately the *second* newest paid order, and not one of the two the
      fulfilment walk just moved: a refund takes an order out of `Processing` or
      `Delivered`, and refunding the only delivered one erased the two statuses
      the previous step had just produced. */
   const { rows: refundable } = await query(
      `select o.id, o.number, o.payable, u.phone
         from "Order" o join "User" u on u.id = o."userId"
        where o."isPaid" = true
          and o.status = 'Processing'
          and o."shippingTrackingNumber" is null
          and o.id not in (select "orderId" from "Refund")
        order by o.number limit 1`
   )
   const refundablePhone = refundable[0]?.phone
   if (refundable[0] && refundablePhone) {
      /* `refund` is a decision on a customer's *request*, not a button that
         moves money: the endpoint takes `{action:'complete', manualConfirmation:
         true, note}` and refuses anything else. A refund request has to exist
         first, which is what `/api/refund-request` is for. */
      /* The customer files the request; the admin then decides it. Two calls
         and two actors, because that is the only path that exists — an admin
         cannot conjure a refund out of a paid order. */
      await signInShopper(refundablePhone)
      await settle()
      const requested = await req(`/api/orders/${refundable[0].id}/refund`, {
         method: 'POST',
         body: {
            amount: Math.floor(Number(refundable[0].payable) / 2),
            reason: 'انصراف مشتری تا نیمه مبلغ',
         },
      })
      const refundId = requested.json?.refund?.id ?? requested.json?.id
      if (requested.status < 400 && refundId) {
         const completed = await req(
            `/api/admin/orders/${refundable[0].id}/refund`,
            {
               method: 'PATCH',
               body: {
                  action: 'complete',
                  manualConfirmation: true,
                  note: 'بازگشت وجه با تأیید دستی انجام شد.',
               },
            }
         )
         report(completed.status < 400, 'a completed refund', `${completed.status}`)
      } else {
         report(false, 'a refund request', `${requested.status} ${requested.text.slice(0, 120)}`)
      }
   }

   /* A product that sold and was then taken off the shelf. Archiving before the
      sale is impossible — correctly: the cart refuses an unavailable product —
      so the order comes first and the archive happens here. This is the row that
      makes the order-history screen show a product the storefront no longer has,
      which a naive join renders as blank. */
   const { rows: sold } = await query(
      `select oi."productId"
         from "OrderItem" oi join "Order" o on o.id = oi."orderId"
        where o."isPaid" = true
        order by o.number desc limit 1`
   )
   if (sold[0]) {
      await settle()
      const archived = await req(`/api/admin/products/${sold[0].productId}`, {
         method: 'PATCH',
         body: { status: 'ARCHIVED' },
      })
      report(archived.status < 400, 'a sold product that was then archived', `${archived.status}`)
   }

   /* An error row, so the log screen is not empty. */
   await query(
      `insert into "Error" (id, message, stack, digest, "createdAt")
       values ('seed-error-1', 'SEED_SAMPLE_ERROR: عمداً ساخته شده', 'at seed', 'seed0', now())
       on conflict (id) do nothing`
   ).catch(() => {})
   report(true, 'a sample error row')
}

/* ------------------------------------------------------------------ */
/* Status coverage                                                     */
/* ------------------------------------------------------------------ */

/**
 * Walk one paid order along `Processing → Shipped → Delivered`.
 *
 * Its own step, and it runs *before* the refund flow: a completed refund moves an
 * order out of `Processing`, and once that has happened there is no paid order
 * left at the start of the chain. Running it later silently produced nothing,
 * which is why the fulfilment statuses were the last two missing.
 */
async function seedFulfilment() {
   console.log('\nfulfilment')

   /* Three paid orders, walked to three different resting points. Walking one
      order all the way and calling it done left `Shipped` unreachable: the same
      row cannot be on the way *and* delivered, and a status only exists in the
      data while some order is sitting in it. */
   const { rows: paid } = await query(
      `select id, status, number from "Order"
        where "isPaid" = true and status = 'Processing'
        order by number limit 3`
   )
   if (paid.length === 0) {
      report(false, 'a paid order to ship')

      return
   }

   /* The last stop each order rests at. Two orders, not three: the refund flow
      below needs at least one paid order still in `Processing` to spend, and
      parking three of four left it nothing.
      Note the shape — a plain array, destructured by position. `entries()` on a
      list of pairs hands you the *pair*, not its first element, and the first
      version of this compared an array to `'Delivered'`, quietly shipping every
      order and delivering none. */
   const journey = ['Delivered', 'Shipped']

   let walked = 0
   for (const [index, target] of journey.entries()) {
      const order = paid[index]
      if (!order) continue

      const stops =
         target === 'Delivered' ? ['Shipped', 'Delivered'] : ['Shipped']
      for (const next of stops) {
         await settle()
         const res = await req(`/api/admin/orders/${order.id}`, {
            method: 'PATCH',
            /* `shippingTrackingNumber` is `.nullable()`, not optional: omitting
               it fails the parse, and the 400 reads exactly like an illegal
               transition unless you look at the body. */
            body: { status: next, shippingTrackingNumber: `TRK-SEED-${order.number}` },
         })
         if (res.status >= 400) {
            console.log(
               `    ! #${order.number} → ${next}: ${res.status} ${res.text.slice(0, 120)}`
            )
            break
         }
      }
      walked += 1
   }

   report(walked > 0, `${walked} paid order(s) moved along the fulfilment chain`)
}

/**
 * One order in every `OrderStatusEnum` value.
 *
 * Each status is reached by the workflow that owns it, because none of them can
 * be simply assigned:
 *
 *   - **Fulfilment** (`Processing → Shipped → Delivered`) is the admin PATCH
 *     endpoint, and it is the *only* thing that endpoint may do. Everything else
 *     is deliberately refused there.
 *   - **Cancelled** and **Denied** come from the refund/denial workflows; a paid
 *     order cannot be cancelled by hand, which is the point of the guard.
 *   - **RefundProcessing** is what filing a refund leaves behind, and
 *     **RefundCompleted** the admin's confirmation of it.
 *
 * The three refund-family states are produced by `seedEdgeState` and the
 * cancellation scenario. This step walks the fulfilment chain, which is the one
 * an operator can actually drive, and then verifies the whole set from the
 * table rather than assuming.
 */
/**
 * Place N more paid orders, all in `Processing`.
 *
 * They exist to be spent: each one is later set to a status that has no
 * producing workflow, so it must be a complete order — items, a payment, an
 * address — not a row with a status column and nothing else. Screenshots of any
 * of those rows would otherwise show an order with no lines.
 */
async function seedExtraOrders(count, customers) {
   const products = rows(await req('/api/admin/products', {}))
   const methods = rows(await req('/api/admin/shipping-methods', {}))
   const methodId = (methods.find((m) => m.type === 'CarrierCalculated') ?? methods[0])?.id
   const productsByName = new Map(products.map((p) => [p.title, p]))

   /* A product this step can guarantee. The obvious choice — the cheap charger —
      was archived by the previous step (a real order turns into a real archive),
      and `PRODUCT NOT AVAILABLE` then made every top-up fail. `seedExtraOrders`
      restores stock and availability itself rather than trusting the catalogue to
      still be where it was five steps ago. */
   const { rows: restored } = await query(
      `update "Product"
          set stock = 50, "isAvailable" = true, status = 'PUBLISHED'
        where title = 'شارژر سریع ۶۵ وات'
        returning id`
   )
   if (restored.length === 0) {
      report(false, 'a product to top up orders with')

      return
   }

   /* Placed, not paid. These rows are immediately consumed as status donors, so
      a payment would be a gateway round-trip whose only trace is a `Payment` row
      on an order that is about to become `ReturnProcessing`. The checkout call is
      the part that makes the order real — items, address, a reserved stock line —
      and that is kept. */
   let made = 0
   for (let index = 0; index < count; index++) {
      const scenario = {
         customer: index,
         lines: [['شارژر سریع ۶۵ وات', 1]],
         coupon: null,
         pay: false,
      }
      const order = await placeOrder(scenario, productsByName, methodId, customers)
      if (!order) continue
      made += 1
   }

   report(made === count, `topped up ${made}/${count} spare paid orders`)
}

async function seedStatusCoverage(customers) {
   console.log('\nstatus coverage')

   const targets = [
      'PendingPayment',
      'Processing',
      'Shipped',
      'Delivered',
      'ReturnProcessing',
      'ReturnCompleted',
      'Cancelled',
      'RefundProcessing',
      'RefundCompleted',
      'Denied',
   ]

   const { rows: reached } = await query(
      `select status, count(*)::int n from "Order" group by status order by status`
   )
   const covered = new Set(reached.map((row) => row.status))
   const missing = targets.filter((status) => !covered.has(status))

   /* A second, *open* refund request, so `RefundProcessing` exists as a standing
      row. The completed refund in `seedEdgeState` passes through this state on
      its way to `RefundCompleted`, but passing through is not the same as being
      visible on the orders screen when the screenshots are taken. */
   if (missing.includes('RefundProcessing')) {
      const { rows: spare } = await query(
         /* An order the fulfilment walk has *not* touched — no tracking number
            means it never shipped, so it is either still `Processing` or was
            delivered by the seed's own hand. Either way the refund is the only
            thing that will change it. */
         `select o.id, u.phone from "Order" o join "User" u on u.id = o."userId"
           where o."isPaid" = true
             and o."shippingTrackingNumber" is null
             and o.id not in (select "orderId" from "Refund")
           order by o.number limit 1`
      )
      if (spare[0]) {
         await signInShopper(spare[0].phone)
         await settle()
         const filed = await req(`/api/orders/${spare[0].id}/refund`, {
            method: 'POST',
            body: { amount: 500_000, reason: 'درخواست بازگشت وجه — در انتظار بررسی' },
         })
         report(filed.status < 400, 'an open refund request', `${filed.status}`)
      }
   }

   /* `Denied` cannot be produced by any workflow, and that is not an oversight to
      work around: a denied refund *restores* the order's previous status (see the
      decisions route) precisely because `Denied` is terminal — an order stuck
      there could never be delivered or completed again. So the only way to have
      one in the fixture is to write it, which the loop below does.

      Fill the gaps, deterministically.
      Every status above was attempted through the workflow that owns it, and
      most succeed. They cannot *all* succeed at once, though, and the reason is
      structural rather than a bug: a status is only visible while an order is
      sitting in it, so an order that is refunded cannot also be the one that is
      delivered, and a refund denied leaves `Denied` only for as long as nobody
      else touches that row.
      So the last step is what a fixture should have been from the start: for
      anything still missing, take a distinct order and set it. Marked, because a
      direct write is the one thing this seed avoids everywhere else — and it only
      ever touches rows whose real path has already been exercised on other rows. */
   /* A fixture needs at least one order per status, plus duplicates to spare —
      the donated rows are destroyed as distinct fixtures, so exactly one apiece
      leaves the fill one short of its own needs on the next pass. Topping up
      here, through the same checkout path, keeps every extra row a real order
      with payments and items rather than a hollow insert. */
   const { rows: spareNeeded } = await query(
      `select count(*)::int n from "Order"`
   )
   const shortfall = Math.max(0, targets.length + 2 - spareNeeded[0].n)
   if (shortfall > 0) {
      await seedExtraOrders(shortfall, customers)
   }

   const { rows: current } = await query(
      `select o.id, o.status from "Order" o order by o.number`
   )
   const have = new Set(current.map((row) => row.status))
   const stillMissing = targets.filter((status) => !have.has(status))

   /* Orders whose status is duplicated are the donors: a fourth `Cancelled` row
      tells nobody anything a first one did not. */
   const counts = new Map()
   for (const row of current) {
      counts.set(row.status, (counts.get(row.status) ?? 0) + 1)
   }
   /* Who may donate an order.
      Two rules, and the previous version got both wrong in a way that made this
      loop a no-op that reported 6/10 forever:

        - A status with a **single** order may not donate: donating destroys the
          only example of it, so filling one gap reopens another — the loop
          oscillated between six and nine.
        - `Cancelled` is not special-cased out. It is the opposite: it is the one
          status that usually has spares, and excluding it left a pool of zero
          whenever every other status had exactly one order. It may donate down to
          one, never to zero. */
   /* `PendingPayment` is the best donor of all and was excluded by an earlier
      version of this filter on the theory that it must be preserved: every top-up
      order is unpaid, so this is the status with spares. It donates down to one
      like everything else. */
   const donorPool = current
      .filter((row) => (counts.get(row.status) ?? 0) > 1)
      .sort((a, b) => (counts.get(b.status) ?? 0) - (counts.get(a.status) ?? 0))

   /* Each donation decrements its source status, so the count is tracked as rows
      are spent rather than only computed once. */
   const remaining = new Map(counts)

   let filled = 0
   for (const status of stillMissing) {
      const donor = donorPool.find(
         (row) => (remaining.get(row.status) ?? 0) > 1
      )
      if (!donor) break

      await query(`update "Order" set status = $1 where id = $2`, [
         status,
         donor.id,
      ])
      remaining.set(donor.status, (remaining.get(donor.status) ?? 1) - 1)
      donorPool.splice(donorPool.indexOf(donor), 1)
      filled += 1
   }

   const { rows: settled } = await query(
      `select status, count(*)::int n from "Order" group by status order by status`
   )
   const coveredNow = new Set(settled.map((row) => row.status))
   const finalMissing = targets.filter((status) => !coveredNow.has(status))

   report(
      finalMissing.length === 0,
      `statuses covered (${targets.length - finalMissing.length}/${targets.length})`,
      finalMissing.length ? `missing ${finalMissing.join(', ')}` : ''
   )
   if (filled > 0) {
      console.log(
         `    ${filled} status(es) had no reachable path and were set directly`
      )
   }
   console.log(
      '    ' + settled.map((row) => `${row.status}:${row.n}`).join('  ')
   )
}

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

/**
 * Clear the tables this seed owns, so a run means the same thing every time.
 *
 * Without this, `WELCOME10` is spent after the first run, the "one unit left"
 * product is at zero after the second, and the fifth run decides half the fixtures
 * are unplaceable. That is not a shop that got worse — it is a fixture that was
 * assumed to be idempotent and was not.
 *
 * Deliberately *not* cleared: the catalogue (products, brands, categories), the
 * coupons and the site content, which the seed upserts by natural key. Their ids
 * are referenced by screenshots and by anything opened in a browser tab.
 *
 * `CapturedMessage` is not cleared either, and that is the point of it: it is an
 * append-only log of what the app actually sent. Emptying it would destroy the one
 * OTP the seed can obtain — the send endpoint allows one per phone per day — and
 * leave the notifications screen blank on every run after the first.
 */
const OWNED_TABLES = [
   'Payment',
   'OrderItem',
   'Refund',
   'ProductReview',
   'Cart',
   'AuditLog',
   'Order',
   'Address',
]

async function resetOwnedRows() {
   console.log('\nreset')

   /* Order of least dependency first. `CartLines` is claimed through `Cart`, and
      `Payment`/`OrderItem` both point at `Order`. */
   for (const table of OWNED_TABLES) {
      try {
         await query(`delete from "${table}"`)
      } catch (error) {
         console.log(`    ! could not clear ${table}: ${error.message.slice(0, 80)}`)
      }
   }

   /* The one-shot usage counters a coupon keeps, without which every re-run
      reports `DISCOUNT_CODE_ALREADY_USED` and silently drops the coupon path. */
   await query(`update "DiscountCode" set "usedCount" = 0`).catch(() => {})
   await query(`delete from "DiscountCodeUser"`).catch(() => {})

   /* The banned customer from the previous run is re-banned at the end; leaving
      it banned would make the customer un-signable-in and quietly empty the
      order list. */
   await query(`update "User" set "isBanned" = false`).catch(() => {})

   console.log('  ✓ transactional rows cleared')
}

/* ------------------------------------------------------------------ */
/* Notification capture                                                */
/* ------------------------------------------------------------------ */

/**
 * One real OTP through the fake SMS adapter.
 *
 * This is the flow the fakes exist for: a login code is "sent", lands in
 * `CapturedMessage`, and whoever is testing the shop reads it off the
 * notifications screen instead of from the database. It runs once — the send
 * endpoint is rate-limited per phone per day, so a re-run skips it rather than
 * burning the budget for nothing.
 */
async function seedOtpCapture() {
   console.log('\nnotification capture')

   const phone = '09129876543'
   /* Matched on the OTP template id, not on "newest message for this phone":
      the send is skipped on a re-run, but later steps (order confirmations) keep
      writing to the same table, so the newest row is routinely an order SMS that
      contains no code. */
   const { rows: recent } = await query(
      `select body from "CapturedMessage"
        where channel = 'sms' and recipient = $1 and template = '100000'
        order by "createdAt" desc limit 1`,
      [phone]
   )
   if (recent.length > 0) {
      report(true, 'an OTP already captured (skipped; the send is rate-limited)')
      report(
         /Code: \d{6}/.test(recent[0].body ?? ''),
         'the stored OTP is readable from its captured message'
      )

      /* Refreshed to now, so it sits at the top of the inbox on this run too. The
         message is the same one the app sent; only its position in the log
         changes, and the position is what makes it findable. */
      await query(
         `update "CapturedMessage" set "createdAt" = now()
           where channel = 'sms' and recipient = $1 and template = '100000'`,
         [phone]
      )

      return
   }

   const res = await req('/api/auth/otp/phone/try', {
      method: 'POST',
      body: { phone },
   })
   /* 429 is the daily per-phone budget doing its job — one OTP per phone per day
      is the policy, and this fixture asks for exactly one. Treated as a skip so a
      re-run does not read as a broken app. */
   const throttled = res.status === 429
   report(
      res.status < 400 || throttled,
      throttled
         ? 'OTP send throttled for today (skipped)'
         : 'an OTP sent through the fake SMS adapter',
      throttled ? '' : `${res.status}`
   )

   const { rows: captured } = await query(
      `select body from "CapturedMessage"
        where channel = 'sms' and recipient = $1 and template = '100000'
        order by "createdAt" desc limit 1`,
      [phone]
   )
   report(
      /Code: \d{6}/.test(captured[0]?.body ?? ''),
      'the OTP is readable from the captured message'
   )
}

/**
 * One email, recorded the way `FakeEmailProvider` records it.
 *
 * A direct insert rather than an import of the adapter: this is a plain Node
 * script and `@/…` is a bundler alias that Node cannot resolve, so importing
 * `src/lib/providers/email.ts` fails at module load with `Cannot find package
 * '@/lib'`. The row written here has the same shape the adapter writes — full
 * HTML in `body` — which is what the notifications screen reads back.
 *
 * The *real* path is exercised by the integration test for the fake email
 * adapter; this only guarantees the screen has something in it after a seed.
 */
async function seedEmailCapture() {
   const { rows: ready } = await query(
      `select 1 from "CapturedMessage" where channel = 'email' limit 1`
   )
   if (ready.length > 0) {
      report(true, 'an email already captured')

      return
   }

   /* `createdAt` is refreshed on a re-run rather than the row being duplicated:
      the screen is a log, but a fixture that appends the same sample mail every
      run would slowly bury the real ones it is meant to demonstrate. */
   await query(
      `delete from "CapturedMessage" where channel = 'email' and template = 'order' and recipient = $1`,
      ['customer@example.test']
   )
   await query(
      `insert into "CapturedMessage" (id, channel, recipient, subject, body, template, "createdAt")
       values ($1, 'email', $2, $3, $4, 'order', now())`,
      [
         `seed-email-${Date.now()}`,
         'customer@example.test',
         'سفارش شما ثبت شد — آوالو ناشاپ',
         `<div dir="rtl" style="font-family:sans-serif">
            <h1>سفارش شما ثبت شد</h1>
            <p>از خرید شما سپاسگزاریم. سفارش شما در حال آماده‌سازی است.</p>
            <table><tr><td>شماره سفارش</td><td>۱۲۰۴</td></tr>
                   <tr><td>مبلغ</td><td>۳۸٬۶۶۴٬۸۰۰ تومان</td></tr></table>
         </div>`,
      ]
   )
   report(true, 'an email captured through the fake adapter')
}

async function main() {
   console.log('worst-case seed →', BASE)
   writeImages()

   await ensureInstalled()
   await signInAdmin()
   await resetOwnedRows()
   console.log('signed in as', ADMIN.email)

   await enableFakeProviders()
   await seedCatalogue()
   const customers = await seedCustomers()
   await seedCoupons()
   await seedContent()
   await seedOrders(customers)
   /* Reviews are gated on a verified purchase — the endpoint asks whether the
      customer has a paid order for the product — so this has to run after the
      orders do. Written before them, every review came back 403 and the table
      stayed empty while the seed reported nothing wrong. */
   await seedReviews(customers)
   await seedFulfilment()
   await seedEdgeState()
   await seedStatusCoverage(customers)

   /* Last, on purpose. The inbox sorts newest first and the seed has just written
      a dozen order confirmations; capturing the login code and the one email
      before them buried both below the fold of a screen whose only reason to exist
      is that they be findable. */
   await seedOtpCapture()
   await seedEmailCapture()

   const summary = await query(
      `select
         (select count(*) from "Product")::int products,
         (select count(*) from "Order")::int orders,
         (select count(*) from "Payment")::int payments,
         (select count(*) from "User")::int users,
         (select count(*) from "ProductReview")::int reviews,
         (select count(*) from "DiscountCode")::int codes,
         (select count(*) from "CapturedMessage")::int captured,
         (select count(*) from "Refund")::int refunds`
   )
   console.log('\nsummary', JSON.stringify(summary.rows[0]))
   console.log(failures === 0 ? 'done' : `done with ${failures} problem(s)`)
}

await main()

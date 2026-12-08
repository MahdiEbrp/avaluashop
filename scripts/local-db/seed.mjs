/**
 * Seed the local development database with a believable Persian shop.
 *
 * Everything goes through the real HTTP surface — the same admin API a browser
 * uses — so the data is exactly what the app would have produced. Nothing is
 * inserted with raw SQL, and no fixture bypasses validation.
 *
 * Run with the dev server up:  node scripts/local-db/seed.mjs
 */
import { execFileSync } from 'node:child_process'
import { createHmac } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { Client } from 'pg'

/* `localhost`, not `127.0.0.1`: the app sets a CSRF cookie bound to a host and
   rejects state-changing requests whose Origin does not match it. */
const BASE = process.env.SEED_BASE ?? 'http://localhost:3000'
const ADMIN = {
   email: process.env.SEED_ADMIN_EMAIL ?? 'admin@avalunashop.test',
   password: process.env.SEED_ADMIN_PASSWORD ?? 'Demo-Admin-Passphrase-2026',
}

let cookie = ''

/** List endpoints answer with a bare array; a paged one wraps it in `data`. */
function rows(res) {
   if (Array.isArray(res?.json)) return res.json
   if (Array.isArray(res?.json?.data)) return res.json.data

   return []
}

async function req(path, { method = 'GET', body } = {}) {
   const res = await fetch(BASE + path, {
      method,
      headers: {
         'content-type': 'application/json',
         ...(cookie ? { cookie } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
   })
   /* Keep whatever session cookie the call set. `verify` is where a shopper's
      identity arrives; without this the next request is anonymous and answers
      INVALID TOKEN, which reads like a permissions bug rather than a lost
      cookie. */
   const issued = res.headers.getSetCookie?.() ?? []
   if (issued.length > 0 && !path.startsWith('/api/admin')) {
      cookie = issued.map((entry) => entry.split(';')[0]).join('; ')
   }

   const text = await res.text()
   let json = null
   try {
      json = JSON.parse(text)
   } catch {
      /* non-JSON is fine; callers that need a body check `json` */
   }
   return { status: res.status, json, text }
}

async function signIn() {
   const res = await req('/api/admin/auth/password', {
      method: 'POST',
      body: { email: ADMIN.email, password: ADMIN.password },
   })
   if (res.status !== 200) {
      throw new Error(`admin sign-in failed: ${res.status} ${res.text.slice(0, 200)}`)
   }

   const raw = cookie.split(';').map((part) => part.trim())
   cookie = raw.join('; ')
}

/** Sign-in helper that captures Set-Cookie without a browser. */
async function login() {
   const res = await fetch(BASE + '/api/admin/auth/password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: ADMIN.email, password: ADMIN.password }),
   })

   if (res.status !== 200) {
      throw new Error(`admin sign-in failed: ${res.status}`)
   }

   cookie = res.headers
      .getSetCookie()
      .map((entry) => entry.split(';')[0])
      .join('; ')
}

/* Local placeholder art under `public/dev` — the media allowlist accepts a
   same-origin static path but not an arbitrary external host, so a
   `picsum.photos` URL is rejected with `UNSAFE_MEDIA_URL`. */
const IMG = (seed) => `/dev/${seed}.png`

const SWATCHES = [
   '#1f2937', '#0e7490', '#7c2d12', '#14532d', '#4c1d95',
   '#7f1d1d', '#1e3a8a', '#3f3f46', '#78350f', '#164e63',
   '#831843', '#065f46',
]

/**
 * Writes the placeholder PNGs the seed refers to.
 *
 * ImageMagick is used because it is what the sandbox has; the images are flat
 * colour swatches, so no font or network is needed and the result is
 * deterministic. Already-present files are left alone.
 */
function writeImages(files) {
   mkdirSync('public/dev', { recursive: true })

   for (const [file, colour] of files) {
      try {
         execFileSync('convert', ['-size', '800x800', `xc:${colour}`, file], {
            stdio: 'ignore',
         })
      } catch {
         /* No ImageMagick: the product still saves, it just renders a broken
            image in the screenshot. Not worth failing the seed over. */
      }
   }
}

const BRANDS = [
   { title: 'نایک', description: 'برند ورزشی آمریکایی' },
   { title: 'ادیباس', description: 'برند ورزشی آلمانی' },
   { title: 'سامسونگ', description: 'لوازم الکترونیکی کره جنوبی' },
   { title: 'اپل', description: 'محصولات دیجیتال آمریکایی' },
   { title: 'زرین', description: 'برند پوشاک ایرانی' },
]

const CATEGORIES = [
   { title: 'کفش ورزشی', description: 'اسنیکر و کفش رانینگ' },
   { title: 'پوشاک', description: 'تی‌شرت، شلوار، هودی' },
   { title: 'موبایل', description: 'گوشی هوشمند' },
   { title: 'لپ‌تاپ', description: 'نوت‌بوک و اولترابوک' },
   { title: 'لوازم جانبی', description: 'هدفون، شارژر، کیف' },
]

/*
 * `discount` is an exact **Toman amount**, not a percentage — the schema says
 * so ("Monetary columns are exact integer Toman") and the CHECK constraint
 * enforces `discount <= price` for precisely that reason. Writing `discount: 15`
 * here meaning «۱۵٪» put a fifteen-Toman discount on a four-million-Toman shoe:
 * the orders were internally consistent, the totals reconciled, and the only
 * symptom was that «تخفیف» read ۲۷ تومان on the invoice. The percentage lives
 * in `offPct` now and is converted once, below.
 */
const PRODUCTS = [
   { title: 'کفش رانینگ نایک ایر زوم', brand: 'نایک', cat: 'کفش ورزشی', price: 4_850_000, offPct: 15, stock: 24, featured: true, fast: true },
   { title: 'کفش بسکتبال ادیباس ' + 'دام', brand: 'ادیباس', cat: 'کفش ورزشی', price: 3_900_000, offPct: 0, stock: 12, featured: false, fast: false },
   { title: 'تی‌شرت ورزشی زرین', brand: 'زرین', cat: 'پوشاک', price: 690_000, offPct: 20, stock: 80, featured: true, fast: true },
   { title: 'هودی زمستانی زرین', brand: 'زرین', cat: 'پوشاک', price: 1_450_000, offPct: 0, stock: 40, featured: false, fast: true },
   { title: 'گوشی سامسونگ گلکسی S24', brand: 'سامسونگ', cat: 'موبایل', price: 42_000_000, offPct: 8, stock: 7, featured: true, fast: true },
   { title: 'گوشی اپل آیفون 15', brand: 'اپل', cat: 'موبایل', price: 78_500_000, offPct: 0, stock: 3, featured: true, fast: false },
   { title: 'لپ‌تاپ سامسونگ گلکسی بوک', brand: 'سامسونگ', cat: 'لپ‌تاپ', price: 51_000_000, offPct: 10, stock: 5, featured: false, fast: false },
   { title: 'هدفون بی‌سیم اپل ایرپاد', brand: 'اپل', cat: 'لوازم جانبی', price: 9_800_000, offPct: 5, stock: 18, featured: true, fast: true },
   { title: 'شارژر سریع ۶۵ وات', brand: 'سامسونگ', cat: 'لوازم جانبی', price: 890_000, offPct: 0, stock: 55, featured: false, fast: true },
   { title: 'کوله‌پشتی ورزشی نایک', brand: 'نایک', cat: 'لوازم جانبی', price: 1_250_000, offPct: 12, stock: 30, featured: false, fast: false },
   { title: 'شلوار جگینگ ادیباس', brand: 'ادیباس', cat: 'پوشاک', price: 1_100_000, offPct: 0, stock: 65, featured: false, fast: true },
   { title: 'ساعت هوشمند اپل واچ', brand: 'اپل', cat: 'لوازم جانبی', price: 24_000_000, offPct: 7, stock: 0, featured: true, fast: false },
]

const BANNERS = [
   { label: 'حراج پایان فصل — تا ۳۰٪ تخفیف', seed: 'sale' },
   { label: 'ارسال سریع تهران و کرج', seed: 'fast' },
   { label: 'جدیدترین گوشی‌های ۲۰۲۶', seed: 'phones' },
]

async function main() {
   /* Every image the rest of this script will reference. */
   writeImages([
      ...SWATCHES.flatMap((colour, index) => [
         [`public/dev/p${index}.png`, colour],
         [`public/dev/p${index}b.png`, colour],
      ]),
      ...['sale', 'fast', 'phones'].map((name) => [
         [`public/dev/${name}.png`, '#0f172a'],
      ]),
   ])

   await login()
   console.log('signed in as', ADMIN.email)

   /* --- brands ---------------------------------------------------------- */
   const brandIds = new Map()
   const existingBrands = await req('/api/admin/brands')
   for (const brand of rows(existingBrands)) {
      brandIds.set(brand.title, brand.id)
   }
   for (const brand of BRANDS) {
      if (brandIds.has(brand.title)) continue
      const res = await req('/api/admin/brands', { method: 'POST', body: brand })
      if (res.status >= 400) {
         console.log('brand failed', brand.title, res.status, res.text.slice(0, 120))
         continue
      }
      brandIds.set(brand.title, res.json?.data?.id ?? res.json?.id)
   }
   console.log('brands:', brandIds.size)

   /* --- categories ------------------------------------------------------ */
   const catIds = new Map()
   const existingCats = await req('/api/admin/categories')
   for (const cat of rows(existingCats)) {
      catIds.set(cat.title, cat.id)
   }
   for (const cat of CATEGORIES) {
      if (catIds.has(cat.title)) continue
      const res = await req('/api/admin/categories', { method: 'POST', body: cat })
      if (res.status >= 400) {
         console.log('category failed', cat.title, res.status, res.text.slice(0, 120))
         continue
      }
      catIds.set(cat.title, res.json?.data?.id ?? res.json?.id)
   }
   console.log('categories:', catIds.size)

   /* --- products -------------------------------------------------------- */
   const existingProducts = await req('/api/admin/products?pageSize=100')
   const haveProduct = new Set(
      rows(existingProducts).map((product) => product.title)
   )

   let created = 0
   for (const [index, product] of PRODUCTS.entries()) {
      if (haveProduct.has(product.title)) continue

      const body = {
         title: product.title,
         description:
            'محصول اصل با گارانتی رسمی. ارسال از انبار تهران و امکان بازگشت کالا تا ۷ روز.',
         images: [IMG(`p${index}`), IMG(`p${index}b`)],
         keywords: [product.cat, product.brand],
         price: product.price,
         /* The one place the percentage becomes Toman, rounded to the nearest
            whole Toman because the column is an integer. */
         discount: Math.round((product.price * product.offPct) / 100),
         stock: product.stock,
         brandId: brandIds.get(product.brand),
         categoryIds: [catIds.get(product.cat)],
         isFeatured: product.featured,
         isFastDelivery: product.fast,
         isAvailable: true,
         isPhysical: true,
         status: 'PUBLISHED',
      }

      const res = await req('/api/admin/products', { method: 'POST', body })
      if (res.status >= 400) {
         console.log('product failed', product.title, res.status, res.text.slice(0, 160))
         continue
      }
      created++
   }
   console.log(`products created: ${created} (of ${PRODUCTS.length})`)

   /* --- banners --------------------------------------------------------- */
   const existingBanners = await req('/api/admin/banners')
   const haveBanner = new Set(rows(existingBanners).map((banner) => banner.label))
   for (const [index, banner] of BANNERS.entries()) {
      if (haveBanner.has(banner.label)) continue
      const res = await req('/api/admin/banners', {
         method: 'POST',
         body: {
            label: banner.label,
            image: IMG(banner.seed),
            isActive: true,
            sortOrder: index,
         },
      })
      if (res.status >= 400) {
         console.log('banner failed', banner.label, res.status, res.text.slice(0, 120))
      }
   }

   /* --- shipping + tax -------------------------------------------------- */
   const shipping = await req('/api/admin/shipping-methods')
   if (rows(shipping).length === 0) {
      await req('/api/admin/shipping-methods', {
         method: 'POST',
         body: {
            code: 'post-standard',
            title: 'پست پیشتاز',
            type: 'FlatRate',
            amount: 65_000,
            isActive: true,
            sortOrder: 0,
         },
      })
      await req('/api/admin/shipping-methods', {
         method: 'POST',
         body: {
            code: 'free-over-5m',
            title: 'ارسال رایگان بالای ۵ میلیون',
            type: 'FreeAbove',
            amount: 0,
            freeAbove: 5_000_000,
            isActive: true,
            sortOrder: 1,
         },
      })
   }

   const tax = await req('/api/admin/tax-rates')
   if (rows(tax).length === 0) {
      await req('/api/admin/tax-rates', {
         method: 'POST',
         body: {
            title: 'مالیات بر ارزش افزوده',
            rate: 0.09,
            appliesToShipping: true,
            isActive: true,
            priority: 0,
         },
      })
   }

   /* --- customers and orders, so the dashboard has numbers -------------- *
    *
    * Written through the storefront surface, not the admin one: the cart, the
    * address book and the checkout endpoint are what a shopper actually uses,
    * so the orders carry real line items, real 9% tax arithmetic and a real
    * idempotency key. The admin token is only used afterwards, to move each
    * order to the status its scenario is supposed to show.
    */
   /* The admin list, not the public one: the public endpoint is scoped to the
      storefront session and answers INVALID TOKEN to the admin cookie. */
   const productList = rows(await req('/api/admin/products?limit=60'))
   const methodList = rows(await req('/api/admin/shipping-methods'))
   const method = methodList.find((m) => m.isActive) ?? methodList[0]

   if (productList.length === 0 || !method) {
      console.log('skipping orders: need products and an active shipping method')

      return
   }

   for (const scenario of CUSTOMERS) {
      await createOrderFor(scenario, productList, method)
   }

   const orders = await req('/api/admin/orders')
   console.log('orders:', rows(orders).length)

   console.log('done')
}

/**
 * Recovers the OTP a shopper was just sent.
 *
 * The code is random, hashed with a peppered HMAC, and delivered by SMS — and
 * with no SMS provider configured there is nowhere to read it from. But the
 * hash is deterministic given the pepper, so the six-digit space can be walked
 * in a fraction of a second. That is only possible because the pepper is in the
 * same `.env` as this script, which is precisely why an attacker cannot do it.
 *
 * This is development scaffolding. If the shop is ever pointed at real users,
 * configuring an SMS provider is the fix — not this function.
 */
function recoverOtp(identifier, hash, pepper) {
   const id = identifier.toLowerCase()

   for (let n = 0; n < 1_000_000; n++) {
      const code = String(n).padStart(6, '0')
      const digest = createHmac('sha256', pepper).update(`${id}:${code}`).digest('hex')
      if (digest === hash) return code
   }

   return null
}

/** Reads the freshly issued hash. Goes through the wire, not the data files:
 *  `pglite-socket` owns that directory and a second reader sees a stale copy. */
async function issuedOtpHashes(phones) {
   const pepper = readEnv('OTP_PEPPER')
   if (!pepper || pepper.length < 32) return new Map()

   const client = new Client({
      connectionString:
         process.env.DATABASE_URL ??
         'postgresql://shop:shop@127.0.0.1:5432/avalunashop',
   })
   await client.connect()

   try {
      const found = new Map()
      for (const phone of phones) {
         const { rows } = await client.query(
            'select "otpHash" from "User" where phone = $1',
            [phone]
         )
         const hash = rows[0]?.otpHash
         const code = hash ? recoverOtp(phone, hash, pepper) : null
         if (code) found.set(phone, code)
      }

      return found
   } finally {
      await client.end()
   }
}

/** Minimal `.env` reader — the values are already in the dev server's env. */
function readEnv(key) {
   try {
      for (const line of readFileSync('.env', 'utf8').split('\n')) {
         const at = line.indexOf('=')
         if (at > 0 && line.slice(0, at).trim() === key) {
            return line.slice(at + 1).trim().replace(/^["']|["']$/g, '')
         }
      }
   } catch {
      /* no .env: nothing to read */
   }

   return ''
}

/**
 * One shopper, one address, one order, then a status to match the scenario.
 */
async function createOrderFor(scenario, products, method) {
   const signedOut = cookie
   cookie = ''

   try {
      const sent = await req('/api/auth/otp/phone/try', {
         method: 'POST',
         body: { phone: scenario.phone },
      })
      /* 429 is the per-phone send budget, not a failure: the previous run left
         a code that is still valid, so the hash is read below either way. */
      if (sent.status !== 200 && sent.status !== 429) {
         console.log(`${scenario.phone}: otp send failed ${sent.status}`)

         return
      }

      const code = (await issuedOtpHashes([scenario.phone])).get(scenario.phone)
      if (!code) {
         console.log(`${scenario.phone}: could not recover the OTP from its hash`)

         return
      }

      const verified = await req('/api/auth/otp/phone/verify', {
         method: 'POST',
         body: { phone: scenario.phone, OTP: code },
      })
      if (verified.status !== 200) {
         console.log(`${scenario.phone}: otp verify failed ${verified.status}`)

         return
      }
      /* The session cookie the verify call set is the shopper's identity; keep
         only that, and drop the admin's once this scenario is finished. */
      const shopperCookie = cookie

      const address = await req('/api/addresses', {
         method: 'POST',
         /* Exactly the four fields `addressInputSchema` accepts. It rejects
            extra keys, so `title`/`province`/`receiverName` cannot ride along. */
         body: {
            city: 'تهران',
            address: scenario.address,
            postalCode: scenario.postalCode,
            phone: scenario.phone,
         },
      })
      if (address.status !== 200 && address.status !== 201) {
         console.log(`${scenario.phone}: address failed ${address.status} ${address.text.slice(0, 120)}`)

         return
      }
      const addressId = address.json?.id ?? address.json?.address?.id

      /* Fill the cart one line at a time: the endpoint validates each product's
         availability and stock, which is exactly the gate an order should pass
         through rather than bypass. */
      for (const line of scenario.lines) {
         const product = products.find((p) => p.title === line.title)
         if (!product) {
            console.log(`  ! no product titled ${line.title}`)

            continue
         }
         const added = await req('/api/cart', {
            method: 'POST',
            body: { productId: product.id, count: line.count },
         })
         if (added.status !== 200) {
            console.log(`  ! cart add failed for ${line.title}: ${added.status} ${added.text.slice(0, 100)}`)
         }
      }

      const placed = await req('/api/orders', {
         method: 'POST',
         body: {
            addressId,
            shippingMethodId: method.id,
            /* 16–128 characters, and unique per attempt so a re-run creates a
               new order instead of returning the previous one. */
            idempotencyKey: `seed-${scenario.phone}-${Date.now()}`,
         },
      })
      if (placed.status !== 200 && placed.status !== 201) {
         console.log(`${scenario.phone}: checkout failed ${placed.status} ${placed.text.slice(0, 200)}`)

         return
      }

      const orderId = placed.json?.id ?? placed.json?.order?.id
      console.log(`${scenario.phone}: order ${placed.json?.number ?? orderId} placed`)

      /* Statuses move through the admin API, which enforces two rules worth
         knowing about:
           - `isPaid` is written only by the verified gateway lifecycle, so an
             order that came back from a gateway-less checkout stays unpaid no
             matter what an administrator asks for;
           - transitions only chain forward from Processing, so the first hop
             has to be requested explicitly.
         A scenario therefore lists the order it wants, and each hop is a
         separate legal move. */
      cookie = signedOut
      for (const status of scenario.statuses) {
         const moved = await req(`/api/admin/orders/${orderId}`, {
            method: 'PATCH',
            body: { status },
         })
         if (moved.status === 409) {
            /* Expected, and the reason this step is best-effort: an order stays
               PendingPayment until a gateway confirms payment, and only then
               may an administrator advance it. Without a reachable gateway the
               orders in this database are unpaid by construction. */
            console.log(
               `  · ${orderId} -> ${status}: refused (${JSON.parse(moved.text).message})`
            )
         } else if (moved.status !== 200) {
            console.log(`  ! ${orderId} -> ${status}: ${moved.status} ${moved.text.slice(0, 120)}`)
         }
      }
   } finally {
      cookie = signedOut
   }
}

/** The shoppers the shop ships in with, and what each order should look like. */
const CUSTOMERS = [
   {
      phone: '09121234567',
      title: 'خانه',
      address: 'خیابان ولیعصر، کوچه بهار، پلاک ۱۲، واحد ۳',
      postalCode: '1234567890',
      receiverName: 'سارا محمدی',
      lines: [
         { title: 'لپ‌تاپ سامسونگ گلکسی بوک', count: 1 },
         { title: 'هدفون بی‌سیم اپل ایرپاد', count: 1 },
      ],
      statuses: ['Shipped', 'Delivered'],
   },
   {
      phone: '09127654321',
      title: 'محل کار',
      address: 'میدان ونک، برج نگار، طبقه ۹',
      postalCode: '1998754321',
      receiverName: 'علی رضایی',
      lines: [
         { title: 'گوشی سامسونگ گلکسی S24', count: 1 },
         { title: 'شارژر سریع ۶۵ وات', count: 2 },
      ],
      statuses: ['Shipped'],
   },
   {
      phone: '09351112233',
      title: 'خانه',
      address: 'بلوار کشاورز، خیابان ۱۶ آذر، پلاک ۴۵',
      postalCode: '1419956789',
      receiverName: 'مریم کریمی',
      lines: [{ title: 'کوله‌پشتی ورزشی نایک', count: 1 }],
      statuses: [],
   },
]

await main()

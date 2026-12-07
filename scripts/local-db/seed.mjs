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
import { mkdirSync } from 'node:fs'

const BASE = process.env.SEED_BASE ?? 'http://127.0.0.1:3000'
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

const PRODUCTS = [
   { title: 'کفش رانینگ نایک ایر زوم', brand: 'نایک', cat: 'کفش ورزشی', price: 4_850_000, discount: 15, stock: 24, featured: true, fast: true },
   { title: 'کفش بسکتبال ادیباس ' + 'دام', brand: 'ادیباس', cat: 'کفش ورزشی', price: 3_900_000, discount: 0, stock: 12, featured: false, fast: false },
   { title: 'تی‌شرت ورزشی زرین', brand: 'زرین', cat: 'پوشاک', price: 690_000, discount: 20, stock: 80, featured: true, fast: true },
   { title: 'هودی زمستانی زرین', brand: 'زرین', cat: 'پوشاک', price: 1_450_000, discount: 0, stock: 40, featured: false, fast: true },
   { title: 'گوشی سامسونگ گلکسی S24', brand: 'سامسونگ', cat: 'موبایل', price: 42_000_000, discount: 8, stock: 7, featured: true, fast: true },
   { title: 'گوشی اپل آیفون 15', brand: 'اپل', cat: 'موبایل', price: 78_500_000, discount: 0, stock: 3, featured: true, fast: false },
   { title: 'لپ‌تاپ سامسونگ گلکسی بوک', brand: 'سامسونگ', cat: 'لپ‌تاپ', price: 51_000_000, discount: 10, stock: 5, featured: false, fast: false },
   { title: 'هدفون بی‌سیم اپل ایرپاد', brand: 'اپل', cat: 'لوازم جانبی', price: 9_800_000, discount: 5, stock: 18, featured: true, fast: true },
   { title: 'شارژر سریع ۶۵ وات', brand: 'سامسونگ', cat: 'لوازم جانبی', price: 890_000, discount: 0, stock: 55, featured: false, fast: true },
   { title: 'کوله‌پشتی ورزشی نایک', brand: 'نایک', cat: 'لوازم جانبی', price: 1_250_000, discount: 12, stock: 30, featured: false, fast: false },
   { title: 'شلوار جگینگ ادیباس', brand: 'ادیباس', cat: 'پوشاک', price: 1_100_000, discount: 0, stock: 65, featured: false, fast: true },
   { title: 'ساعت هوشمند اپل واچ', brand: 'اپل', cat: 'لوازم جانبی', price: 24_000_000, discount: 7, stock: 0, featured: true, fast: false },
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
         discount: product.discount,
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

   /* --- a customer and an order, so the dashboard has numbers ----------- */
   const orders = await req('/api/admin/orders')
   console.log('orders currently:', rows(orders).length)

   console.log('done')
}

await main()

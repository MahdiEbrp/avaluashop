/**
 * Screenshot the running app at desktop and mobile widths.
 *
 * The sandbox has no system Chromium, so this uses the serverless build from
 * `@sparticuz/chromium` plus the NSS/NSPR libraries that ship inside its own
 * `al2023.tar.br` — the only combination that launches without a package
 * manager or network access to a browser CDN.
 *
 *   node scripts/local-db/shoot.mjs [outDir]
 */
import { mkdirSync } from 'node:fs'
import { decompressBrotli } from './brotli.mjs'
import chromium from '@sparticuz/chromium'
import puppeteer from 'puppeteer-core'

const OUT = process.argv[2] ?? 'artifacts/screens'
const BASE = process.env.SHOOT_BASE ?? 'http://localhost:3000'
const ADMIN = {
   email: process.env.SEED_ADMIN_EMAIL ?? 'admin@avalunashop.test',
   password: process.env.SEED_ADMIN_PASSWORD ?? 'Demo-Admin-Passphrase-2026',
}

const DESKTOP = { width: 1440, height: 900, deviceScaleFactor: 1 }
const MOBILE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }

/** Pages worth capturing, with a selector that must appear before the shot. */
const PAGES = [
   { name: 'storefront-home', path: '/', ready: 'body' },
   { name: 'storefront-products', path: '/products', ready: 'body' },
   { name: 'storefront-product', path: null, ready: 'body' },
   { name: 'admin-login', path: '/admin/login', ready: 'form' },
   { name: 'admin-dashboard', path: '/admin', ready: 'body' },
   { name: 'admin-products', path: '/admin/products', ready: 'body' },
   { name: 'admin-orders', path: '/admin/orders', ready: 'body' },
   { name: 'admin-categories', path: '/admin/categories', ready: 'body' },
   { name: 'admin-tax', path: '/admin/tax', ready: 'body' },
   { name: 'admin-gateways', path: '/admin/gateways', ready: 'body' },
   { name: 'admin-shipping', path: '/admin/shipping', ready: 'body' },
   /* The screens this task added: the captured inbox the fakes write to, and the
      fake gateway a customer is sent to. */
   { name: 'admin-notifications', path: '/admin/notifications', ready: 'body' },
   /* Split by channel: a dozen order confirmations push the one login code out of
      view, and the code is the thing the fake SMS adapter exists to make
      readable. Also splits the two channels in the screenshots, so a reader can
      see that each one is actually recording. */
   { name: 'admin-notifications-sms', path: '/admin/notifications?channel=sms', ready: 'body' },
   { name: 'admin-notifications-email', path: '/admin/notifications?channel=email', ready: 'body' },
]

async function prepareLibraries() {
   const lib = await decompressBrotli(
      new URL(
         '../../node_modules/@sparticuz/chromium/bin/al2023.tar.br',
         import.meta.url
      )
   )

   return lib
}

async function main() {
   mkdirSync(OUT, { recursive: true })

   const libDir = await prepareLibraries()
   process.env.LD_LIBRARY_PATH = `${libDir}:${process.env.LD_LIBRARY_PATH ?? ''}`

   const executablePath = await chromium.executablePath()
   const browser = await puppeteer.launch({
      executablePath,
      headless: 'shell',
      args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--no-zygote'],
      env: process.env,
   })

   const results = []

   /* One context for both widths: the session cookie has to survive the swap,
      exactly as it would for a real operator who resizes the window. A second
      context would start anonymous and photograph the login page for every
      mobile route. */
   const context = await browser.createBrowserContext()
   const page = await context.newPage()

   for (const viewport of [
      { label: 'desktop', metrics: DESKTOP },
      { label: 'mobile', metrics: MOBILE },
   ]) {
      await page.setViewport(viewport.metrics)
      /* A width change alone does not re-run responsive JS after a reload. */
      await page.reload({ waitUntil: 'networkidle2' }).catch(() => {})

      /* Sign in before navigating.
         The real login form is a Client Component, and hydration is not
         reliable in this sandbox's headless build (the HMR socket is refused,
         which leaves the form's submit disabled). Posting to the same endpoint
         the form posts to is the honest equivalent: it runs the real argon2
         verification and sets the real, HTTPOnly session cookies. */
      if (viewport.label === 'desktop') {
         await page.goto(`${BASE}/admin/login`, { waitUntil: 'networkidle2' })
         await page.screenshot({ path: `${OUT}/desktop-admin-login.png` })

         const signIn = await page.evaluate(async (credentials) => {
            const res = await fetch('/api/admin/auth/password', {
               method: 'POST',
               headers: { 'content-type': 'application/json' },
               body: JSON.stringify(credentials),
            })

            return { status: res.status, body: await res.text() }
         }, ADMIN)

         results.push({
            page: 'login',
            status: signIn.status === 200 ? 'ok' : 'error',
            message: `HTTP ${signIn.status} ${signIn.body.slice(0, 80)}`,
         })

         if (signIn.status !== 200) {
            throw new Error(`admin sign-in failed: ${signIn.status} ${signIn.body}`)
         }
      }

      /* A product detail page: take the first product from the listing. */
      let productPath = null
      if (!productPath) {
         await page.goto(`${BASE}/products`, { waitUntil: 'networkidle2' })
         productPath = await page.evaluate(() => {
            const link = document.querySelector('a[href^="/products/"]')

            return link?.getAttribute('href') ?? null
         })
      }

      for (const target of PAGES) {
         const path =
            target.name === 'storefront-product' ? productPath : target.path
         if (!path) continue

         const url = `${BASE}${path}`
         try {
            await page.goto(url, { waitUntil: 'networkidle2', timeout: 45_000 })
            await page.waitForSelector(target.ready, { timeout: 15_000 })
            /* Let fonts and images settle; a blurry Vazirmatn shot is useless. */
            await page.evaluate(() => document.fonts?.ready)
            await new Promise((resolve) => setTimeout(resolve, 400))

            const file = `${OUT}/${viewport.label}-${target.name}.png`
            await page.screenshot({ path: file, fullPage: false })
            results.push({
               page: target.name,
               viewport: viewport.label,
               file,
               status: 'ok',
               url,
            })
         } catch (error) {
            results.push({
               page: target.name,
               viewport: viewport.label,
               status: 'error',
               message: String(error).split('\n')[0].slice(0, 160),
               url,
            })
         }
      }

      /* A full-page capture of the captured-messages screen. The fake-adapter
         inbox is a long list by nature and the two rows that matter most — the
         OTP and the one email — are the oldest, so a viewport-sized shot shows
         four order confirmations and proves nothing about the fakes. */
      try {
         await page.goto(`${BASE}/admin/notifications`, { waitUntil: 'networkidle2' })
         await page.waitForSelector('body')
         await new Promise((resolve) => setTimeout(resolve, 300))
         await page.screenshot({
            path: `${OUT}/${viewport.label}-admin-notifications-full.png`,
            fullPage: true,
         })
         results.push({
            page: 'admin-notifications-full',
            viewport: viewport.label,
            status: 'ok',
         })
      } catch (error) {
         results.push({
            page: 'admin-notifications-full',
            viewport: viewport.label,
            status: 'error',
            message: String(error).slice(0, 120),
         })
      }

      /* A full-page mobile capture of the admin products table, where the
         responsive layout matters most. */
      if (viewport.label === 'mobile') {
         try {
            await page.goto(`${BASE}/admin/products`, { waitUntil: 'networkidle2' })
            await page.screenshot({ path: `${OUT}/mobile-admin-products-full.png`, fullPage: true })
            results.push({ page: 'admin-products-full', viewport: 'mobile', status: 'ok' })
         } catch (error) {
            results.push({ page: 'admin-products-full', viewport: 'mobile', status: 'error', message: String(error).slice(0, 120) })
         }
      }

   }

   await context.close()
   await browser.close()

   for (const row of results) {
      console.log(
         [row.viewport ?? '-', row.page, row.status, row.message ?? row.file ?? ''].join(' | ')
      )
   }
}

await main()

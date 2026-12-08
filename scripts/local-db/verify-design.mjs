/**
 * Verify the design fixes by eye, at the widths they broke at.
 *
 * The dialog centring, the row menu and the products table are all things whose
 * correctness is *positional* — you cannot tell from the source whether the
 * dialog sits in the middle of the viewport, whether the menu is clipped by the
 * table's scroll wrapper, or whether the card layout is the one being shown at
 * 375px. So this drives a real browser and takes pictures.
 *
 *   node scripts/local-db/verify-design.mjs [outDir]
 */
import { mkdirSync } from 'node:fs'
import { decompressBrotli } from './brotli.mjs'
import chromium from '@sparticuz/chromium'
import puppeteer from 'puppeteer-core'

const OUT = process.argv[2] ?? 'artifacts/verify'
const BASE = process.env.SHOOT_BASE ?? 'http://localhost:3000'
const ADMIN = {
   email: process.env.SEED_ADMIN_EMAIL ?? 'admin@avalunashop.test',
   password: process.env.SEED_ADMIN_PASSWORD ?? 'Demo-Admin-Passphrase-2026',
}

const WIDTHS = [
   { label: '375', width: 375, height: 812, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
   { label: '768', width: 768, height: 1024, deviceScaleFactor: 1 },
   { label: '1280', width: 1280, height: 800, deviceScaleFactor: 1 },
]

const notes = []

async function main() {
   mkdirSync(OUT, { recursive: true })

   const libDir = await decompressBrotli(
      new URL('../../node_modules/@sparticuz/chromium/bin/al2023.tar.br', import.meta.url)
   )
   process.env.LD_LIBRARY_PATH = `${libDir}:${process.env.LD_LIBRARY_PATH ?? ''}`

   const browser = await puppeteer.launch({
      executablePath: await chromium.executablePath(),
      headless: 'shell',
      args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--no-zygote'],
      env: process.env,
   })

   const context = await browser.createBrowserContext()
   const page = await context.newPage()
   await page.setViewport(WIDTHS[2])

   /* Sign in through the real endpoint, as shoot.mjs does. */
   await page.goto(`${BASE}/admin/login`, { waitUntil: 'networkidle2' })
   const signIn = await page.evaluate(async (credentials) => {
      const res = await fetch('/api/admin/auth/password', {
         method: 'POST',
         headers: { 'content-type': 'application/json' },
         body: JSON.stringify(credentials),
      })

      return { status: res.status, body: await res.text() }
   }, ADMIN)

   if (signIn.status !== 200) {
      throw new Error(`sign-in failed: ${signIn.status} ${signIn.body.slice(0, 200)}`)
   }

   /* Confirm the document direction — every positional fix here assumes RTL,
      and a screenshot of an LTR page would prove nothing. */
   await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle2' })
   notes.push({ check: 'document direction', value: await page.evaluate(() => document.dir) })

   for (const viewport of WIDTHS) {
      await page.setViewport(viewport)
      await page.goto(`${BASE}/admin/products`, { waitUntil: 'networkidle2' })
      await page.waitForSelector('table, article', { timeout: 30_000 })
      await new Promise((resolve) => setTimeout(resolve, 400))

      await page.screenshot({ path: `${OUT}/products-${viewport.label}.png` })

      /* Which layout is on screen? The table wrapper is `hidden md:block` and the
         cards are `md:hidden`, so exactly one of them must be visible at every
         width — that was the whole point of the fix. */
      notes.push({
         check: `layout at ${viewport.label}px`,
         value: await page.evaluate(() => {
            const table = document.querySelector('table')
            const tableVisible = Boolean(table?.offsetParent)

            /* Mobile cards are <li> rows inside the `md:hidden` wrapper. */
            const card = document.querySelector('ul.md\\:hidden > li')
            const cardVisible = Boolean(card?.offsetParent)

            return tableVisible && cardVisible
               ? 'BOTH VISIBLE'
               : tableVisible
                 ? 'table'
                 : cardVisible
                   ? 'cards'
                   : 'NEITHER VISIBLE'
         }),
      })

      /* The row menu: open it and measure whether it escaped the scroll wrapper.
         Before the fix it was an absolutely positioned div inside
         `overflow-x-auto`, so it was clipped — the complaint was exactly this. */
      /* Only the desktop table has the ⋯ menu; below `md` it is the cards, and
         the trigger is inside a `hidden` element so a real click cannot land.
         Radix opens on `pointerdown`, so a synthetic `element.click()` — which
         fires only a click event — leaves it shut: the click has to be real. */
      const triggerHandle = await page.evaluateHandle(() => {
         const buttons = [...document.querySelectorAll('button')]
         const button = buttons.find(
            /* Prefix-matched: the label contains a ZWNJ that is easy to mistype,
               and a wrong string would silently skip the whole check. */
            (el) =>
               (el.getAttribute('aria-label') ?? '').startsWith('اقدام') &&
               el.offsetParent
         )

         return button ?? null
      })

      if (await triggerHandle.evaluate((el) => Boolean(el))) {
         await triggerHandle.asElement().click()
         await new Promise((resolve) => setTimeout(resolve, 400))

         const geometry = await page.evaluate(() => {
            const menu = document.querySelector('[role="menu"]')
            if (!menu) return { found: false }

            const rect = menu.getBoundingClientRect()

            return {
               found: true,
               /* A portal renders at the end of <body>, not inside the table. */
               portalled: !menu.closest('table'),
               inViewport:
                  rect.top >= 0 &&
                  rect.left >= 0 &&
                  rect.right <= window.innerWidth &&
                  rect.bottom <= window.innerHeight,
               width: Math.round(rect.width),
            }
         })

         notes.push({ check: `row menu at ${viewport.label}px`, value: JSON.stringify(geometry) })
         await page.screenshot({ path: `${OUT}/row-menu-${viewport.label}.png` })
         await page.keyboard.press('Escape')
         await new Promise((resolve) => setTimeout(resolve, 250))
      }

      /* The logout dialog is the one that was off-centre: `start-1/2` in RTL
         resolves to `right: 50%`, which pushes the box a half-width to the left
         of centre instead of centring it. Measure the box against the viewport. */
      const accountShown = await page.evaluate(() => {
         const buttons = [...document.querySelectorAll('button')]
         const button = buttons.find(
            (el) =>
               (el.getAttribute('aria-label') ?? '').includes('حساب') && el.offsetParent
         )
         if (!button) return false
         button.click()

         return true
      })

      if (accountShown) {
         await new Promise((resolve) => setTimeout(resolve, 300))
         {
            /* The last item is «خروج»; the menu is small enough to walk. */
            const clicked = await page.evaluate(() => {
               const items = [...document.querySelectorAll('[role="menuitem"]')]
               const out = items.find((el) => el.textContent?.includes('خروج'))
               if (!out) return false
               out.click()

               return true
            })

            if (clicked) {
               await page.waitForSelector('[role="dialog"]', { timeout: 10_000 })
               await new Promise((resolve) => setTimeout(resolve, 350))

               const box = await page.evaluate(() => {
                  const dialog = document.querySelector('[role="dialog"]')
                  if (!dialog) return { found: false }

                  const rect = dialog.getBoundingClientRect()
                  const centre = rect.left + rect.width / 2
                  const viewportCentre = window.innerWidth / 2

                  return {
                     found: true,
                     /* Under ~1px the box is centred; tens of pixels means the
                        logical-property bug survived. */
                     offByPx: Math.round(Math.abs(centre - viewportCentre)),
                     width: Math.round(rect.width),
                     viewportWidth: window.innerWidth,
                  }
               })

               notes.push({ check: `logout dialog at ${viewport.label}px`, value: JSON.stringify(box) })
               await page.screenshot({ path: `${OUT}/logout-dialog-${viewport.label}.png` })

               /* Close it so the next width starts clean. */
               await page.keyboard.press('Escape')
               await new Promise((resolve) => setTimeout(resolve, 250))
            }
         }
      }
   }

   /* The mobile drawer must open against the *right* edge: this is an RTL
      interface, and the drawer was pinned with `end-0`, which in RTL is the
      left. Nothing about the trigger, the dialog or its links differs, so only
      a measurement catches it. */
   await page.setViewport(WIDTHS[0])
   await page.goto(`${BASE}/admin/products`, { waitUntil: 'networkidle2' })
   await page.waitForSelector('table, article, ul', { timeout: 30_000 })
   await new Promise((resolve) => setTimeout(resolve, 500))

   const drawerTrigger = await page.evaluateHandle(() =>
      [...document.querySelectorAll('button')].find(
         (el) => el.getAttribute('aria-label') === 'باز کردن منو'
      ) ?? null
   )

   if (await drawerTrigger.evaluate((el) => Boolean(el))) {
      await drawerTrigger.asElement().click()
      await new Promise((resolve) => setTimeout(resolve, 800))

      notes.push({
         check: `drawer at ${WIDTHS[0].label}px`,
         value: JSON.stringify(
            await page.evaluate(() => {
               const panel = document.getElementById('admin-mobile-nav')
               if (!panel) return { found: false }

               const rect = panel.getBoundingClientRect()

               return {
                  found: true,
                  gapRight: Math.round(window.innerWidth - rect.right),
                  gapLeft: Math.round(rect.left),
                  /* RTL: inline-start is the right edge. */
                  side:
                     rect.right >= window.innerWidth - 1
                        ? 'right'
                        : rect.left <= 1
                          ? 'left'
                          : 'middle',
                  fullHeight: Math.round(rect.height) === window.innerHeight,
               }
            })
         ),
      })

      await page.screenshot({ path: `${OUT}/drawer-${WIDTHS[0].label}.png` })

      /* Escape must leave the page usable for the rest of the run. */
      await page.keyboard.press('Escape')
      await new Promise((resolve) => setTimeout(resolve, 300))
   }

   /* The sidebar must not exist below `lg`, and must exist above it. */
   for (const viewport of WIDTHS) {
      await page.setViewport(viewport)
      await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle2' })
      await new Promise((resolve) => setTimeout(resolve, 400))
      await page.screenshot({ path: `${OUT}/dashboard-${viewport.label}.png` })

      notes.push({
         check: `sidebar at ${viewport.label}px`,
         value: await page.evaluate(() => {
            const nav = document.querySelector('nav[aria-label], aside nav, aside')
            const visible = Boolean(nav?.offsetParent)

            return visible ? 'visible' : 'hidden'
         }),
      })
   }

   console.log(JSON.stringify(notes, null, 2))

   /* A report nobody reads is not a check. These are the invariants the fixes
      promised, so a regression has to fail the command rather than scroll past
      in a wall of JSON. */
   const failures = []

   for (const note of notes) {
      if (note.check.startsWith('layout at')) {
         /* Exactly one of the two layouts may be visible; the wrapper for each
            is `hidden` at the other breakpoint. */
         if (note.value === 'NEITHER VISIBLE' || note.value === 'BOTH VISIBLE') {
            failures.push(`${note.check}: ${note.value}`)
         }
      }

      if (note.check.startsWith('row menu')) {
         const geometry = JSON.parse(note.value)
         if (!geometry.found || !geometry.portalled || !geometry.inViewport) {
            failures.push(`${note.check}: ${note.value}`)
         }
      }

      if (note.check.startsWith('logout dialog')) {
         const box = JSON.parse(note.value)
         /* Sub-pixel rounding is fine; a half-width offset means the logical
            `start`/`end` property is resolving to a physical side again. */
         if (!box.found || box.offByPx > 2) {
            failures.push(`${note.check}: ${note.value}`)
         }
      }

      if (note.check.startsWith('drawer at')) {
         const drawer = JSON.parse(note.value)
         if (!drawer.found) {
            failures.push(`${note.check}: did not open`)
         } else if (drawer.side !== 'right') {
            failures.push(
               `${note.check}: opened on the ${drawer.side} (RTL expects right)`
            )
         } else if (!drawer.fullHeight) {
            failures.push(`${note.check}: not full height`)
         }
      }

      if (note.check.startsWith('sidebar at')) {
         /* Visible at `lg` and above, hidden below it. */
         const width = Number.parseInt(note.check.match(/(\d+)px/)[1], 10)
         const expected = width >= 1024 ? 'visible' : 'hidden'
         if (note.value !== expected) {
            failures.push(`${note.check}: expected ${expected}, got ${note.value}`)
         }
      }
   }

   await browser.close()

   if (failures.length > 0) {
      console.error(`\n${failures.length} check(s) failed:`)
      for (const failure of failures) console.error(`  ✗ ${failure}`)
      process.exitCode = 1

      return
   }

   console.log('\nall checks passed')
}

await main()

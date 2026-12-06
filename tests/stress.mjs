/**
 * Stress suite.
 *
 * Drives the production build with a closed-loop load generator over real HTTP
 * (keep-alive sockets, no fetch overhead) and reports throughput and latency
 * percentiles at increasing concurrency.
 *
 *   1. ramp: 10 → 25 → 50 → 100 concurrent clients, 10s each
 *   2. leak probe: one level run twice back to back, RSS compared
 *   3. authenticated API burst at 50 concurrent clients
 *   4. spike: 400 simultaneous cold requests
 *   5. memory: RSS sampled after every level and printed as a curve
 *
 * Memory is judged by comparing identical work against itself, not against an
 * absolute ceiling. A server under 100 concurrent clients legitimately holds
 * more than one under 10, so a rising number across the ramp is expected and
 * says nothing about leaks; only growth across two consecutive runs of the
 * same level means allocations are surviving instead of being reclaimed.
 *
 *   npm run test:stress
 *
 * Thresholds are deliberately strict — this should fail the build if the app
 * starts returning 5xx or degrades catastrophically under load.
 */
import http from 'node:http'

import {
   adminCookieFor,
   createCatalogProduct,
   ensureInstalled,
} from './bootstrap.mjs'
import {
   BASE,
   PORT,
   check,
   closeDb,
   currentOtp,
   req,
   section,
   serverRssMiB,
   startServer,
   stopServer,
   summary,
} from './harness.mjs'

const agent = new http.Agent({ keepAlive: true, maxSockets: Infinity })

function get(path, cookie) {
   return new Promise((resolve, reject) => {
      const request = http.request(
         {
            host: '127.0.0.1',
            port: PORT,
            path,
            method: 'GET',
            agent,
            headers: cookie ? { cookie } : {},
         },
         (res) => {
            let bytes = 0
            res.on('data', (chunk) => (bytes += chunk.length))
            res.on('end', () => resolve({ status: res.statusCode, bytes }))
            res.on('error', reject)
         }
      )
      request.setTimeout(30_000, () => request.destroy(new Error('timeout')))
      request.on('error', reject)
      request.end()
   })
}

function percentile(sorted, p) {
   if (!sorted.length) return 0
   const idx = Math.min(
      sorted.length - 1,
      Math.ceil((p / 100) * sorted.length) - 1
   )
   return sorted[Math.max(0, idx)]
}

function fmt(n) {
   return n.toFixed(0).padStart(6)
}

/**
 * Request each route once so every module graph, RSC payload and DB query the
 * suite will later exercise has already been paid for. Failures are ignored on
 * purpose: the load levels that follow are what assert the app answers.
 */
async function warmUp(paths) {
   for (const path of new Set(paths)) {
      await get(path).catch(() => undefined)
   }
}

/** Give the server a moment to finish lazy allocation and any pending GC. */
function settle() {
   return new Promise((resolve) => setTimeout(resolve, 1_500))
}

async function runLevel({ concurrency, durationMs, paths, cookie, label }) {
   const deadline = Date.now() + durationMs
   const latencies = []
   const statuses = new Map()
   let connections = 0
   let bytes = 0
   let cursor = 0

   const started = process.hrtime.bigint()

   async function worker() {
      while (Date.now() < deadline) {
         const path = paths[cursor++ % paths.length]
         const t0 = process.hrtime.bigint()
         try {
            const res = await get(path, cookie)
            latencies.push(Number(process.hrtime.bigint() - t0) / 1e6)
            bytes += res.bytes
            statuses.set(res.status, (statuses.get(res.status) ?? 0) + 1)
         } catch {
            connections++
         }
      }
   }

   await Promise.all(Array.from({ length: concurrency }, worker))

   const elapsed = Number(process.hrtime.bigint() - started) / 1e6
   const sorted = [...latencies].sort((a, b) => a - b)
   const server5xx = [...statuses.entries()]
      .filter(([s]) => s >= 500)
      .reduce((a, [, n]) => a + n, 0)

   const report = {
      label,
      concurrency,
      requests: latencies.length,
      rps: latencies.length / (elapsed / 1000),
      p50: percentile(sorted, 50),
      p95: percentile(sorted, 95),
      p99: percentile(sorted, 99),
      max: sorted[sorted.length - 1] ?? 0,
      connections,
      server5xx,
      statuses: Object.fromEntries(
         [...statuses.entries()].sort((a, b) => a[0] - b[0])
      ),
      bytes,
   }

   console.log(
      `  ${String(report.concurrency).padStart(4)} clients │ ` +
         `${String(report.requests).padStart(5)} req │ ` +
         `${fmt(report.rps)} req/s │ ` +
         `p50 ${fmt(report.p50)}ms  p95 ${fmt(report.p95)}ms  p99 ${fmt(report.p99)}ms  max ${fmt(report.max)}ms │ ` +
         `${(report.bytes / 1024 / 1024).toFixed(1)}MB`
   )

   return report
}

async function main() {
   console.log('booting production server…')
   await startServer()

   /* No seed script exists, so the suite builds the same real fixtures the
      e2e suite does: an installed database (wizard on a fresh one) and one
      purchasable product through the admin API. */
   const installed = await ensureInstalled()
   const adminCookie = installed
      ? await adminCookieFor(installed.ownerEmail)
      : null
   const productId = adminCookie
      ? await createCatalogProduct(adminCookie)
      : null
   if (!productId) {
      check(
         'bootstrap: fixtures are ready',
         false,
         'the suite cannot continue without an administrator and a product'
      )
      const ok = summary()
      stopServer()
      await closeDb()
      process.exit(ok ? 0 : 1)
   }
   const product = { id: productId }

   /* A real customer through the real OTP sign-up — there is no seeded user. */
   const userEmail = `stress-customer-${Date.now()}@example.com`
   await req('/api/auth/otp/email/try', {
      method: 'POST',
      body: { email: userEmail },
   })
   const issued = await currentOtp('User', userEmail)
   const verify = await req('/api/auth/otp/email/verify', {
      method: 'POST',
      body: { email: userEmail, OTP: issued },
   })
   const cookie = verify.setCookie
      .find((c) => c.startsWith('token='))
      ?.split(';')[0]
   check(
      'session established for the authenticated burst',
      Boolean(cookie),
      verify.status
   )

   const mix = [
      '/',
      '/products',
      '/products',
      '/cart',
      `/products/${product.id}`,
      '/blog',
      '/login',
   ]

   /* Serve every route once before measuring anything. A cold Next.js server
      loads route modules and fills its caches on first request; counting that
      as the load test's memory growth would fail the check on a code change
      that merely adds a page. */
   await warmUp(mix)

   /* Settle before sampling: RSS only falls after V8 collects, and a sample
      taken mid-collection reports garbage that has already been freed. */
   await settle()

   /* ---------------------------------------------------------------- */
   section('1. Ramp — public pages, closed-loop clients')

   const rssBefore = serverRssMiB()

   const levels = [10, 25, 50, 100]
   const reports = []
   const rssSamples = []
   for (const concurrency of levels) {
      reports.push(
         await runLevel({
            concurrency,
            durationMs: 10_000,
            paths: mix,
            label: 'public',
         })
      )
      rssSamples.push(serverRssMiB())
   }

   /* The leak probe: the same level, twice, back to back, with nothing between
      the two samples. This is what separates "leaking" from merely "busy" —
      the first pass has already warmed the caches and pools, so a healthy
      server answers the second pass at roughly the same RSS, while a leak
      stacks another round of per-request survivors on top. Comparing two
      different concurrency levels cannot show this: 100 clients legitimately
      hold far more in-flight state than 10. */
   section('2. Leak probe — identical load twice, back to back')

   await runLevel({
      concurrency: 50,
      durationMs: 10_000,
      paths: mix,
      label: 'probe-a',
   })
   await settle()
   const rssProbeA = serverRssMiB()

   await runLevel({
      concurrency: 50,
      durationMs: 10_000,
      paths: mix,
      label: 'probe-b',
   })
   await settle()
   const rssProbeB = serverRssMiB()

   section('3. Authenticated API burst — 50 clients on /api/products')

   const apiReport = await runLevel({
      concurrency: 50,
      durationMs: 8_000,
      paths: ['/api/products', '/api/products', '/api/cart', '/api/orders'],
      cookie,
      label: 'api',
   })

   section('4. Spike — 400 simultaneous requests')

   const spikeStarted = process.hrtime.bigint()
   const spike = await Promise.all(
      Array.from({ length: 400 }, (_, i) =>
         get(mix[i % mix.length]).catch((e) => ({ error: e.message }))
      )
   )
   const spikeMs = Number(process.hrtime.bigint() - spikeStarted) / 1e6
   const spikeErrors = spike.filter((r) => r.error || r.status >= 500).length
   const spikeOk = spike.filter((r) => r.status === 200).length
   console.log(
      `  400 concurrent │ ${(spikeMs / 1000).toFixed(2)}s wall │ ${spikeOk}/400 → 200 │ ${spikeErrors} failed`
   )

   /* Sample after the burst has drained. Reading RSS the instant 400 requests
      finish measures the spike's live allocations, not a leak — and those are
      exactly what the next GC will reclaim. */
   await settle()
   const rssAfter = serverRssMiB()

   /* ---------------------------------------------------------------- */
   section('5. Verdict')

   const all = [...reports, apiReport]
   const totalRequests = all.reduce((a, r) => a + r.requests, 0)
   const totalConnErrors = all.reduce((a, r) => a + r.connections, 0)
   const total5xx = all.reduce((a, r) => a + r.server5xx, 0)
   const peakRps = Math.max(...all.map((r) => r.rps))

   check(
      `${totalRequests.toLocaleString()} requests completed`,
      totalRequests > 0,
      `peak ${peakRps.toFixed(0)} req/s`
   )
   check(
      'zero dropped connections',
      totalConnErrors === 0,
      `${totalConnErrors} failures`
   )
   check(
      'zero 5xx responses under load',
      total5xx === 0,
      `${total5xx} server errors`
   )
   check(
      'every response was a 200',
      all.every((r) => Object.keys(r.statuses).every((s) => s === '200')),
      JSON.stringify(
         Object.fromEntries(all.map((r) => [r.concurrency, r.statuses]))
      )
   )
   check(
      '400-request spike: no failures, no 5xx',
      spikeErrors === 0 && spikeOk === 400,
      `${spikeOk}/400 ok in ${(spikeMs / 1000).toFixed(2)}s`
   )
   check(
      'p95 latency stays under 4s even at 100 concurrent clients',
      reports.every((r) => r.p95 < 4000),
      reports.map((r) => `${r.concurrency}c=${r.p95.toFixed(0)}ms`).join(' ')
   )
   check(
      'throughput scales from 10 → 100 clients instead of collapsing',
      Math.min(...reports.map((r) => r.rps)) > 0 &&
         reports[reports.length - 1].rps >= reports[0].rps * 0.5,
      reports.map((r) => `${r.concurrency}c=${r.rps.toFixed(0)}`).join(' ') +
         ' req/s'
   )
   const curve = [rssBefore, ...rssSamples, rssProbeA, rssProbeB, rssAfter]
      .filter((v) => v != null)
      .map((v) => v.toFixed(0))
      .join(' → ')
   console.log(`  RSS curve │ ${curve} MB`)

   const leakCeiling = 150
   if (rssProbeA != null && rssProbeB != null) {
      /* An absolute cap cannot distinguish a busy server from a leaking one.
         This compares identical work against itself: only growth across two
         consecutive runs of the same level indicates that survivors are
         accumulating rather than being reclaimed. */
      const growth = rssProbeB - rssProbeA
      check(
         'memory is flat across identical load: no per-request survivors',
         growth < leakCeiling,
         `${rssProbeA.toFixed(0)}MB → ${rssProbeB.toFixed(0)}MB ` +
            `(+${growth.toFixed(0)}MB over a repeat of the same level, limit +${leakCeiling}MB)`
      )
   }

   /* Persisted results for the write-up. */
   const { writeFileSync } = await import('node:fs')
   writeFileSync(
      new URL('./stress-report.json', import.meta.url),
      JSON.stringify(
         {
            generatedAt: new Date().toISOString(),
            reports,
            apiReport,
            spike: { spikeOk, spikeErrors, spikeMs },
            rssBefore,
            rssSamples,
            rssProbeA,
            rssProbeB,
            rssAfter,
         },
         null,
         2
      )
   )
}

main()
   .then(async () => {
      const ok = summary()
      agent.destroy()
      stopServer()
      await closeDb()
      process.exit(ok ? 0 : 1)
   })
   .catch(async (error) => {
      console.error('\nstress crashed:', error)
      agent.destroy()
      stopServer()
      await closeDb().catch(() => {})
      process.exit(1)
   })

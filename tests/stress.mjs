/**
 * Stress suite.
 *
 * Drives the production build with a closed-loop load generator over real HTTP
 * (keep-alive sockets, no fetch overhead) and reports throughput and latency
 * percentiles at increasing concurrency.
 *
 *   1. ramp: 10 → 25 → 50 → 100 concurrent clients, 10s each
 *   2. authenticated API burst at 50 concurrent clients
 *   3. spike: 400 simultaneous cold requests
 *   4. memory: server RSS after a warm-up, sampled after every level
 *
 * The memory baseline is taken *after* a warm-up pass. Sampling it on a cold
 * server charges one-time start-up work — loading each route's module graph,
 * compiling the RSC payload shape, filling the router cache, opening the
 * Prisma pool — to the load test, and the "growth" it reports is really the
 * cost of serving the app's pages for the first time ever.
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

   section('2. Authenticated API burst — 50 clients on /api/products')

   const apiReport = await runLevel({
      concurrency: 50,
      durationMs: 8_000,
      paths: ['/api/products', '/api/products', '/api/cart', '/api/orders'],
      cookie,
      label: 'api',
   })

   section('3. Spike — 400 simultaneous requests')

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
   section('4. Verdict')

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
   if (rssBefore != null && rssAfter != null) {
      /* One-time start-up allocation is excluded by the warm-up, so what is
         left is growth under load. A run that keeps climbing level over level
         is exactly the shape of a leak; the curve is printed in full so the
         trend is legible in the log, not just the verdict. */
      const curve = [rssBefore, ...rssSamples, rssAfter]
         .filter((v) => v != null)
         .map((v) => v.toFixed(0))
         .join(' → ')
      check(
         'server memory does not run away under load',
         rssAfter < rssBefore * 2 + 200,
         `${curve} MB (limit ${(rssBefore * 2 + 200).toFixed(0)} MB)`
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

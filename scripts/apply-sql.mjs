#!/usr/bin/env node
/**
 * Applies the SQL files given on the command line to the database at
 * DATABASE_URL. Run by `vercel-build` (scripts/vercel-build.sh) so Neon
 * receives the additive schema changes on the next production deploy — no
 * manual step in the Neon console required.
 *
 * Every statement here must be idempotent (`IF NOT EXISTS` / drop-then-add),
 * so running this on each build is a cheap no-op once applied. Statement
 * splitting lives in `scripts/split-sql.mjs`: it runs on `;` but keeps
 * dollar-quoted blocks (`DO $$ ... $$`) intact, so PL/pgSQL blocks may carry
 * internal semicolons (the catalog migration uses them for `CREATE TYPE`).
 *
 * Usage: node scripts/apply-sql.mjs prisma/sql/2026-12-02-add-is-fast-delivery.sql prisma/sql/2026-12-03-admin-panel-redesign.sql prisma/sql/2026-12-04-catalog-attributes-variants.sql
 */
import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import {
   LEDGER_DDL,
   LEDGER_TABLE,
   partitionMigrations,
   recordStatement,
   shouldSkipApplied,
} from './migration-ledger.mjs'
import { splitStatements } from './split-sql.mjs'
import { withRetry } from './sql-retry.mjs'

const files = process.argv.slice(2)
if (files.length === 0) {
   console.error('usage: node scripts/apply-sql.mjs <file.sql> [more.sql ...]')
   process.exit(1)
}

const url = process.env.DATABASE_URL
if (!url) {
   console.error('DATABASE_URL is not set; refusing to run SQL migrations.')
   process.exit(1)
}

// Neon requires TLS. When the URL carries an explicit `sslmode` (e.g.
// `sslmode=require`) pg honours it; otherwise default to encrypted without
// certificate verification, matching Neon's documented node-pg setup.
const ssl = /sslmode=/i.test(url) ? undefined : { rejectUnauthorized: false }

/**
 * Neon's pooler drops idle connections, and a build machine is idle between
 * files: reading each file from disk is fast, but the pooler's own timeout is
 * measured in seconds, not milliseconds. A dropped socket surfaces as an
 * `'error'` event on the Client, and with no listener attached `pg` turns that
 * event into an unhandled one — which is exactly how the 2026-12-05 deploy died
 * after `2026-12-05-audit-log.sql`: `Error: Connection terminated unexpectedly`,
 * `Unhandled 'error' event`, and no further migrations.
 *
 * So: a listener, and a reconnect that keeps going. The retry policy lives in
 * `scripts/sql-retry.mjs` so its "which errors are worth retrying" answer can
 * be tested without a socket. Every statement in `prisma/sql/` is idempotent by
 * contract, so replaying the current file from its first statement after a
 * reconnect is safe. The ledger row is written only after the file's last
 * statement, so it stays truthful.
 */
let client = null
/** Set when the pooler drops the socket. Reconnecting clears it. */
let clientBroken = false

async function connect() {
   const next = new Client({ connectionString: url, ssl })
   /* Without this listener a mid-run drop is an uncaught exception that kills
      the process with no message about which file was in flight. */
   next.on('error', (error) => {
      clientBroken = true
      console.error(
         `connection error: ${(error && error.message) || error} (will reconnect)`
      )
   })
   await next.connect()
   clientBroken = false
   return next
}

/**
 * Run one statement through the retry policy, rebuilding the connection when
 * the previous attempt was killed by a dropped socket. Any other error
 * propagates on the first attempt.
 */
function run(statement, values) {
   return withRetry(
      async () => {
         if (!client || clientBroken) {
            if (client) await client.end().catch(() => {})
            client = await connect()
         }
         return client.query(statement, values)
      },
      {
         onRetry: async (error, attempt) => {
            console.error(
               `retrying statement after ${(error && error.message) || error} (attempt ${attempt})`
            )
            clientBroken = true
         },
      }
   )
}

const skipApplied = shouldSkipApplied()

try {
   client = await connect()

   /* The ledger is a record, not a gate — see scripts/migration-ledger.mjs for
      why. It is created before anything is read so a first run records itself
      like any other. */
   await run(LEDGER_DDL)
   const ledger = await run(
      `SELECT "name" FROM "${LEDGER_TABLE}" ORDER BY "appliedAt"`
   )
   const recorded = ledger.rows.map((row) => row.name)

   const { apply, skipped } = partitionMigrations(files, recorded, skipApplied)
   if (skipped.length > 0) {
      console.log(
         `ledger: skipping ${skipped.length} already-applied file(s) (MIGRATION_LEDGER_SKIP=1)`
      )
   }

   for (const file of apply) {
      const sql = await readFile(file, 'utf8')
      const statements = splitStatements(sql)
      /* Retry is per statement, so a drop in the middle of a file replays the
         remaining statements only. The statements before the drop are already
         applied, and the idempotency contract makes re-running any of them
         harmless if the driver reports the failure on the wrong side. */
      for (const statement of statements) {
         await run(statement)
      }
      const record = recordStatement(file)
      await run(record.text, record.values)
      console.log(`applied ${file} (${statements.length} statement(s))`)
   }
} catch (error) {
   console.error(`sql migration failed: ${(error && error.message) || error}`)
   process.exit(1)
} finally {
   await client?.end().catch(() => {
      // ignore teardown errors either way
   })
}

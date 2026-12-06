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

/* One connection for the whole run: the ledger has to be read before the
   first file is applied and written after each one, and a connection per file
   would triple the round-trips to a remote Neon instance for no benefit. */
const client = new Client({ connectionString: url, ssl })
const skipApplied = shouldSkipApplied()

try {
   await client.connect()

   /* The ledger is a record, not a gate — see scripts/migration-ledger.mjs for
      why. It is created before anything is read so a first run records itself
      like any other. */
   await client.query(LEDGER_DDL)
   const ledger = await client.query(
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
      for (const statement of statements) {
         await client.query(statement)
      }
      const record = recordStatement(file)
      await client.query(record.text, record.values)
      console.log(`applied ${file} (${statements.length} statement(s))`)
   }
} catch (error) {
   console.error(`sql migration failed: ${(error && error.message) || error}`)
   process.exit(1)
} finally {
   await client.end().catch(() => {
      // ignore teardown errors either way
   })
}

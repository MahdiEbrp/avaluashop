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

for (const file of files) {
   const sql = await readFile(file, 'utf8')
   const statements = splitStatements(sql)

   const client = new Client({ connectionString: url, ssl })
   try {
      await client.connect()
      for (const statement of statements) {
         await client.query(statement)
      }
      console.log(`applied ${file} (${statements.length} statement(s))`)
   } catch (error) {
      console.error(`failed to apply ${file}: ${(error && error.message) || error}`)
      process.exit(1)
   } finally {
      await client.end().catch(() => {
         // ignore teardown errors either way
      })
   }
}

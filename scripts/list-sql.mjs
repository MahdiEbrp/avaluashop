#!/usr/bin/env node
/**
 * Lists the SQL migrations in `prisma/sql/`, in the order they must be applied.
 *
 * The build used to name the files one by one in `scripts/vercel-build.sh`,
 * which silently skipped any migration that was not spelled out there: the
 * `owner-password-reset` migration added two `Owner` columns to
 * `prisma/schema.prisma` but never reached the database, so the deploy shipped
 * code that wrote columns the table did not have.
 *
 * Discovering the directory instead makes that failure impossible — a new
 * `prisma/sql/<date>-<name>.sql` is applied on the next build with no script
 * change — and the filename convention (an ISO date prefix) already carries the
 * ordering. `scripts/vercel-build.sh` and the `sql-migrations` unit test both
 * use this, so there is one definition of "what gets applied".
 *
 * Usage:
 *   node scripts/list-sql.mjs            # one path per line
 *   node scripts/list-sql.mjs --check    # exit 1 if the directory has no .sql
 */
import { readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

/** Repository root, resolved from this file so the cwd does not matter. */
export const ROOT = fileURLToPath(new URL('..', import.meta.url))
export const SQL_DIR = 'prisma/sql'

/** Matches the migration filename convention: `YYYY-MM-DD-<slug>.sql`. */
const MIGRATION_NAME = /^\d{4}-\d{2}-\d{2}-[a-z0-9-]+\.sql$/

/**
 * Migration filenames in apply order (oldest date first, then alphabetical).
 * A file that does not follow the convention is reported rather than skipped:
 * ordering it wrongly could run a statement against a table that does not
 * exist yet.
 *
 * @param {string[]} names directory entries
 * @returns {{ files: string[], invalid: string[] }}
 */
export function migrationFiles(names) {
   const sql = names.filter((name) => name.endsWith('.sql')).toSorted()
   const files = sql.filter((name) => MIGRATION_NAME.test(name))
   const invalid = sql.filter((name) => !MIGRATION_NAME.test(name))
   return { files, invalid }
}

/** Absolute-free paths relative to the repo root, ready for `apply-sql.mjs`. */
export async function listMigrations() {
   const names = await readdir(`${ROOT}${SQL_DIR}`, { withFileTypes: true }).then(
      (entries) =>
         entries.filter((entry) => entry.isFile()).map((entry) => entry.name)
   )
   const { files, invalid } = migrationFiles(names)
   if (invalid.length > 0) {
      throw new Error(
         `Unordered SQL migration(s) in ${SQL_DIR}: ${invalid.join(', ')}. ` +
            'Rename to YYYY-MM-DD-<slug>.sql so the apply order is defined.'
      )
   }
   return files.map((name) => `${SQL_DIR}/${name}`)
}

// `import.meta.url` is only the entry point when this file is run directly.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
   try {
      const files = await listMigrations()
      if (files.length === 0) {
         console.error(`no .sql migrations found in ${SQL_DIR}`)
         process.exit(1)
      }
      for (const file of files) console.log(file)
   } catch (error) {
      console.error((error && error.message) || error)
      process.exit(1)
   }
}

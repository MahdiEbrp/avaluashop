import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import {
   ROOT,
   SQL_DIR,
   listMigrations,
   migrationFiles,
} from '../../../scripts/list-sql.mjs'

const BUILD_SCRIPT = `${ROOT}scripts/vercel-build.sh`

/**
 * `security/detect-non-literal-fs-filename` only accepts a literal path, and
 * these reads are all inside the repository by construction: `ROOT` comes from
 * this file's own location and the file list from `listMigrations()`.
 *
 * The lint disable is deliberate and narrow: it is suppressed on this one
 * wrapper, not across the suite, so a read introduced anywhere else still
 * fails the build.
 */
// eslint-disable-next-line security/detect-non-literal-fs-filename -- path is repo-relative, built from this file's location
const readRepoFile = (path: string) => readFile(path, 'utf8')

/**
 * Guards the migration path into production.
 *
 * `prisma/sql/2026-12-04-owner-password-reset.sql` added two `Owner` columns to
 * `prisma/schema.prisma`, but `scripts/vercel-build.sh` enumerated migrations
 * by hand and never listed it — so the deploy shipped code that wrote columns
 * the production table did not have, and owner profile edits and password
 * resets failed with a Prisma error. These tests fail if the build ever goes
 * back to a hand-maintained list, or if a migration stops following the naming
 * rule the ordering depends on.
 */

describe('SQL migrations reach the production build', () => {
   it('discovers every file in prisma/sql, not a hand-written subset', async () => {
      const listed = await listMigrations()

      /* Every discovered migration is a real file under prisma/sql. */
      expect(listed.length).toBeGreaterThan(0)
      for (const file of listed) {
         expect(file.startsWith(`${SQL_DIR}/`)).toBe(true)
         await expect(readRepoFile(`${ROOT}${file}`)).resolves.toContain(';')
      }
   })

   it('applies the owner password-reset migration', async () => {
      const listed = await listMigrations()

      /* The regression this suite exists for: this file must always be part
         of the build, whether or not someone remembers to name it. */
      expect(listed).toContain(
         `${SQL_DIR}/2026-12-04-owner-password-reset.sql`
      )
   })

   it('orders migrations by date so a later one can depend on an earlier one', async () => {
      const listed = await listMigrations()
      const sorted = [...listed].toSorted((a, b) => a.localeCompare(b))

      expect(listed).toEqual(sorted)
   })

   it('has no SQL file that the ordering rule would drop', async () => {
      /* `listMigrations` throws on a misfiled name; calling it is the assert. */
      await expect(listMigrations()).resolves.toBeInstanceOf(Array)
   })

   it('build script applies the discovered list instead of named files', async () => {
      const script = await readRepoFile(BUILD_SCRIPT)

      expect(script).toContain('node scripts/list-sql.mjs')
      expect(script).toContain('node scripts/apply-sql.mjs "${migrations[@]}"')

      /* A hard-coded `<date>-<name>.sql` argument is the bug this pins. The
         header comment names the skipped file on purpose, so look at the
         commands only. */
      const commands = script
         .split('\n')
         .filter((line) => !line.trimStart().startsWith('#'))
         .join('\n')
      expect(commands).not.toMatch(/\d{4}-\d{2}-\d{2}-[a-z-]+\.sql/)
   })

   it('rejects a migration whose name carries no sortable date', () => {
      const { files, invalid } = migrationFiles([
         '2026-12-02-add-is-fast-delivery.sql',
         'notes.sql',
         '2026-12-04-owner-password-reset.sql',
         'README.md',
      ])

      /* Non-SQL files are ignored; SQL files that cannot be ordered are not. */
      expect(files).toEqual([
         '2026-12-02-add-is-fast-delivery.sql',
         '2026-12-04-owner-password-reset.sql',
      ])
      expect(invalid).toEqual(['notes.sql'])
   })

   it('fails the build when nothing is left to apply', async () => {
      const script = await readRepoFile(BUILD_SCRIPT)

      expect(script).toContain('exit 1')
      expect(script).toContain('set -euo pipefail')
   })

   it('suits the SQL it feeds: the splitter keeps one statement per ALTER', async () => {
      const { splitStatements } = await import('../../../scripts/split-sql.mjs')
      const sql = await readRepoFile(
         `${ROOT}${SQL_DIR}/2026-12-04-owner-password-reset.sql`
      )

      /* Three `ALTER`/index statements, so the applied schema is complete. */
      const statements = splitStatements(sql)
      expect(statements).toHaveLength(3)
      expect(statements.join('\n')).toContain('"passwordResetHash"')
      expect(statements.join('\n')).toContain('"passwordResetExpiresAt"')
   })
})

describe('list-sql entry point', () => {
   it('resolves the repo root from its own location', () => {
      expect(ROOT).toBe(fileURLToPath(new URL('../../../', import.meta.url)))
      expect(SQL_DIR).toBe('prisma/sql')
   })
})

/**
 * The production bug this test exists to prevent recurring.
 *
 * `scripts/vercel-build.sh` applies `prisma/sql/` and does NOT run
 * `prisma db push` — on purpose, because `db push` on a live database is not
 * a reviewed change. So a field added to `schema.prisma` that no SQL file
 * carries reaches production as code writing a column that is not there:
 *
 *     P2022: The column `isGlobal of relation AttributeDefinition` does not
 *     exist in the current database.
 *
 * Development and CI both run `db push`, so neither path ever saw it.
 *
 * This reads the schema and the SQL directory and fails on the same gap.
 * Only the tables the specs redesign touched are checked: the rest of the
 * schema predates the SQL directory (it was created by `db push`), and a
 * whole-schema check would fail on that baseline rather than on regressions.
 */
const MODEL_START = /^model (\w+) \{$/
const MODEL_END = '}'

/** The model names declared in the schema, used to tell a relation from an enum. */
function modelNames(schema: string): Set<string> {
   const names = new Set<string>()
   for (const line of schema.split('\n')) {
      const match = /^model (\w+) \{$/.exec(line)
      if (match) names.add(match[1])
   }
   return names
}

const isRelationType = (type: string, models: Set<string>) =>
   models.has(type.replace(/[?]$/, ''))

/** Field lines of one model: `name Type @attrs`, comments stripped. */
function scalarColumns(schema: string, table: string): string[] {
   const lines = schema.split('\n')
   const start = lines.findIndex((line) => MODEL_START.test(line) && line.includes(table))

   if (start === -1) return []

   const models = modelNames(schema)
   const body: string[] = []
   for (let index = start + 1; index < lines.length; index += 1) {
      const line = lines[index].trim()
      if (line === MODEL_END) break
      /* `@@index`, `@@unique` … are block attributes, not fields. */
      if (line.length > 0 && !line.startsWith('//') && !line.startsWith('@@')) {
         body.push(line)
      }
   }

   return body
      .map((line) => line.split(/\s+/))
      /* A relation is an array (`options AttributeOption[]`) or a capitalised
         model type (`group AttributeGroup?`); a scalar type is lower-case. */
      .filter((parts) => parts.length >= 2)
      /* A relation is either a list (`options AttributeOption[]`) or a
         capitalised *model* name (`group AttributeGroup?`). A capitalised
         type is not automatically a relation — `type AttributeType` is a
         Prisma enum, and it is a real column. */
      .filter((parts) => !parts[1].endsWith('[]'))
      .filter((parts) => !isRelationType(parts[1], models))
      .map((parts) => parts[0])
}

describe('every schema field reaches production', () => {
   it('names each attributes-table column in some prisma/sql file', async () => {
      const schema = await readRepoFile(`${ROOT}prisma/schema.prisma`)
      const files = await listMigrations()
      const contents = await Promise.all(
         files.map((file) => readRepoFile(`${ROOT}${file}`))
      )
      const sql = contents.join('\n')

      for (const table of ['AttributeDefinition', 'AttributeGroup']) {
         const columns = scalarColumns(schema, table)

         expect(columns.length, `model ${table} not found in schema`).toBeGreaterThan(0)

         const missing = columns.filter((column) => !sql.includes(`"${column}"`))

         expect(
            missing,
            `columns of ${table} that no prisma/sql file names — production built by vercel-build.sh would not have them`
         ).toEqual([])
      }
   })
})

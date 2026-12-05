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

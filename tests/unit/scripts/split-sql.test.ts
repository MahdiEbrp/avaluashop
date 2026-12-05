import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { splitStatements } from '../../../scripts/split-sql.mjs'

import { ROOT, SQL_DIR } from '../../../scripts/list-sql.mjs'

/**
 * Statement splitting is the seam between a hand-written `.sql` file and what
 * PostgreSQL actually receives. A splitter bug does not surface locally — the
 * file looks fine — it surfaces mid-deploy, as a syntax error in
 * `scripts/vercel-build.sh`, which under `set -euo pipefail` fails the build.
 *
 * The cases below are the ones that have already bitten or nearly bitten:
 * string literals containing `;`, `--` inside a literal, doubled-quote
 * escapes, and the dollar-quoted PL/pgSQL blocks the catalog migration needs.
 */
/**
 * Every path passed here is built from `ROOT` (this file's own location) plus
 * a literal under `prisma/sql`, so it cannot escape the repository.
 */
// eslint-disable-next-line security/detect-non-literal-fs-filename -- repo-relative paths built from this file's location
const readRepoFile = (path: string) => readFile(path, 'utf8')

describe('splitStatements', () => {
   describe('single-quoted literals', () => {
      it('keeps a literal containing a semicolon inside one statement', () => {
         const statements = splitStatements(
            "COMMENT ON INDEX my_index IS 'identity; NULLS NOT DISTINCT'; SELECT 1;"
         )

         expect(statements).toHaveLength(2)
         expect(statements[0]).toBe(
            "COMMENT ON INDEX my_index IS 'identity; NULLS NOT DISTINCT'"
         )
      })

      it('does not strip `--` that appears inside a literal', () => {
         const statements = splitStatements("SELECT 'a -- b' AS note;")

         expect(statements).toEqual(["SELECT 'a -- b' AS note"])
      })

      it('treats a doubled quote as an escape, not as the end of the literal', () => {
         const statements = splitStatements("SELECT 'it''s; fine' AS note; SELECT 2;")

         expect(statements).toEqual([
            "SELECT 'it''s; fine' AS note",
            'SELECT 2',
         ])
      })

      it('does not open a dollar quote from a tag inside a literal', () => {
         const statements = splitStatements("SELECT '$$ not a tag' AS note; SELECT 3;")

         expect(statements).toEqual(["SELECT '$$ not a tag' AS note", 'SELECT 3'])
      })
   })

   describe('dollar-quoted blocks', () => {
      it('keeps a DO block whole despite internal semicolons', () => {
         const statements = splitStatements(
            'DO $$ BEGIN RAISE EXCEPTION e; END $$; SELECT 1;'
         )

         expect(statements).toHaveLength(2)
         expect(statements[0]).toBe('DO $$ BEGIN RAISE EXCEPTION e; END $$')
      })

      it('handles a tagged block and a literal holding the tag text', () => {
         const statements = splitStatements(
            "$body$ SELECT 'x'; $body$; SELECT 'still; here';"
         )

         expect(statements).toHaveLength(2)
         expect(statements[1]).toBe("SELECT 'still; here'")
      })
   })

   describe('comment handling', () => {
      it('drops a trailing line comment', () => {
         expect(splitStatements('SELECT 1; -- done\n')).toEqual(['SELECT 1'])
      })

      it('ignores a comment that ends the file without a newline', () => {
         expect(splitStatements('SELECT 1; -- no newline')).toEqual(['SELECT 1'])
      })
   })

   it('drops empty statements instead of sending blanks to the server', () => {
      expect(splitStatements(';;;\n  ;\n')).toEqual([])
   })
})

describe('the line-identity migration', () => {
   const FILE = `${SQL_DIR}/2026-12-05-line-identity-nulls-not-distinct.sql`

   it('is applied by the build, i.e. it is discoverable', async () => {
      const { listMigrations } = await import('../../../scripts/list-sql.mjs')

      await expect(listMigrations()).resolves.toContain(FILE)
   })

   it('fails loudly on PostgreSQL older than 15 before using the syntax', async () => {
      const sql = await readRepoFile(`${ROOT}${FILE}`)
      const statements = splitStatements(sql)
      const versionGuard = statements.findIndex((statement) =>
         statement.includes('server_version_num')
      )
      const firstIndexCreation = statements.findIndex((statement) =>
         statement.includes('CREATE UNIQUE INDEX')
      )

      /* The guard must come first: otherwise an old server dies on a syntax
         error instead of the actionable message. */
      expect(versionGuard).toBeGreaterThanOrEqual(0)
      expect(firstIndexCreation).toBeGreaterThan(versionGuard)
      expect(statements[versionGuard]).toContain('150000')
   })

   it('dedupes both tables before creating either unique index', async () => {
      const sql = await readRepoFile(`${ROOT}${FILE}`)
      const statements = splitStatements(sql)
      const cartDelete = statements.findIndex(
         (statement) =>
            statement.includes('DELETE FROM "CartItem"') &&
            statement.includes('ROW_NUMBER')
      )
      const orderDelete = statements.findIndex(
         (statement) =>
            statement.includes('DELETE FROM "OrderItem"') &&
            statement.includes('ROW_NUMBER')
      )
      const cartIndex = statements.findIndex((statement) =>
         statement.includes('"UniqueCartItem_nulls_not_distinct"')
      )
      const orderIndex = statements.findIndex((statement) =>
         statement.includes('"UniqueOrderItem_nulls_not_distinct"')
      )

      expect(cartDelete).toBeGreaterThanOrEqual(0)
      expect(orderDelete).toBeGreaterThanOrEqual(0)
      expect(cartIndex).toBeGreaterThan(cartDelete)
      expect(orderIndex).toBeGreaterThan(orderDelete)
      expect(orderIndex).toBeGreaterThan(cartIndex)
   })

   it('does not sum counts, which could exceed the cart API maximum', async () => {
      const sql = await readRepoFile(`${ROOT}${FILE}`)

      /* `cartLine.count.max(99)` — a summed survivor could be unsavable. */
      expect(sql).not.toMatch(/SUM\s*\(/i)
      expect(sql).toMatch(/ORDER BY "id"/)
   })

   it('declares NULLS NOT DISTINCT on the full line identity', async () => {
      const sql = await readRepoFile(`${ROOT}${FILE}`)

      expect(sql).toContain(
         'ON "CartItem" ("cartId", "productId", "variantId") NULLS NOT DISTINCT'
      )
      expect(sql).toContain(
         'ON "OrderItem" ("orderId", "productId", "variantId") NULLS NOT DISTINCT'
      )
   })

   it('is idempotent: every creating statement is guarded', async () => {
      const sql = await readRepoFile(`${ROOT}${FILE}`)
      const creating = splitStatements(sql).filter((statement) =>
         /^\s*CREATE\s/i.test(statement)
      )

      expect(creating.length).toBeGreaterThan(0)
      for (const statement of creating) {
         expect(statement).toContain('IF NOT EXISTS')
      }
   })

   it('keeps every statement valid on its own', async () => {
      const sql = await readRepoFile(`${ROOT}${FILE}`)

      /* A split half would show up as an unbalanced quote or dollar tag. The
         splitter is the code under test; this asserts the migration was
         written so the splitter has something valid to produce. */
      for (const statement of splitStatements(sql)) {
         const dollars = statement.match(/\$\$/g)?.length ?? 0
         expect(dollars % 2).toBe(0)
         const quotes = (statement.match(/'/g) ?? []).length
         expect(quotes % 2).toBe(0)
      }
   })
})

describe('splitStatements — comment and dollar-quote interaction', () => {
   /**
    * A `DO` block whose own comments contain an apostrophe is the shape that
    * broke one shipped migration: the quote opened a string literal that never
    * closed, the rest of the file was appended to the `DO`, and the migration
    * "applied" as a single statement. These pin the three characters that must
    * be inert inside a dollar-quoted body.
    */
   it('does not treat an apostrophe inside a dollar-quoted block as a quote', () => {
      const sql = [
         'DO $$ BEGIN /* Prisma\'s default name */ NULL; END $$;',
         "SELECT 'after';",
      ].join('\n')

      const statements = splitStatements(sql)

      expect(statements).toHaveLength(2)
      expect(statements[0]).toContain('DO $$')
      expect(statements[1]).toBe("SELECT 'after'")
   })

   it('does not treat a block comment inside a dollar-quoted block as a comment', () => {
      /* If this were stripped as a comment the `;` inside it would still be
         body, so the assertion is on the statement count rather than text. */
      const sql = [
         'DO $$ BEGIN /* a; b */ NULL; END $$;',
         'SELECT 1;',
      ].join('\n')

      expect(splitStatements(sql)).toHaveLength(2)
   })

   it('strips a block comment that sits between statements', () => {
      const sql = [
         'SELECT 1;',
         '/* a note; with a semicolon and an apostrophe like this one\'s */',
         'SELECT 2;',
      ].join('\n')

      const statements = splitStatements(sql)

      expect(statements).toHaveLength(2)
      expect(statements[1]).toBe('SELECT 2')
   })

   it('keeps a block comment from fusing the tokens around it', () => {
      /* A comment between two tokens must not fuse them into one. */
      expect(splitStatements('SELECT/*c*/1;')).toEqual(['SELECT 1'])
   })

   it('handles nested block comments, which PostgreSQL allows', () => {
      const sql = 'SELECT 1; /* outer /* inner */ still outer */ SELECT 2;'

      const statements = splitStatements(sql)

      expect(statements).toHaveLength(2)
      expect(statements[1]).toBe('SELECT 2')
   })
})

describe('split-sql entry point', () => {
   it('resolves fixtures relative to the repository root', () => {
      expect(ROOT).toBe(fileURLToPath(new URL('../../../', import.meta.url)))
   })
})

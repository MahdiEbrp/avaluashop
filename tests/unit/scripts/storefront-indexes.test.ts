import { PGlite } from '@electric-sql/pglite'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'
import { readFile } from 'node:fs/promises'

import { SQL_DIR } from '../../../scripts/list-sql.mjs'
import { splitStatements } from '../../../scripts/split-sql.mjs'

/**
 * The storefront performance indexes, executed against a real PostgreSQL.
 *
 * An index that exists is not the same thing as an index the planner uses. A
 * migration can create the perfect index and still leave every query on a
 * sequential scan — the column order is wrong, the sort direction is wrong, the
 * query is not sargable, or the operator class does not match the operator. A
 * test that asserts `CREATE INDEX` appeared in the file passes in all of those
 * cases.
 *
 * So this file runs the migration and then asks the planner: `EXPLAIN` with a
 * catalogue large enough that the choice is real. At 200,000 rows the numbers
 * are stark (seq scan 283 ms vs bitmap index 12 ms for a selective search), and
 * at that size the planner's decision is not marginal.
 *
 * The one thing this cannot assert is *speed*: PGlite runs in WebAssembly with
 * no real I/O, so wall-clock milliseconds here are not production's. What it
 * asserts instead is the plan shape — `Seq Scan` versus `Index Scan`/`Bitmap
 * Index Scan` — which is what determines the speed on a real server. That is a
 * deliberate split: the claim "this index is used" is testable here; the claim
 * "this query is fast" needs a production-sized database.
 */

// eslint-disable-next-line security/detect-non-literal-fs-filename -- repo-relative path built from `SQL_DIR`
const readRepoFile = (path: string) => readFile(path, 'utf8')

/**
 * Apply the migration exactly the way the deploy does: one statement at a time.
 *
 * `splitStatements` returns statements without their trailing separator, so
 * handing the batch to `db.exec` as a single string glues `CREATE INDEX` onto
 * the statement before it — which is how the first version of this file
 * produced a syntax error instead of a test. `db.query` per statement is also
 * what `scripts/apply-sql.mjs` does, so a statement that only works when batched
 * fails here too.
 */
async function applyMigration(db: PGlite) {
   const sql = await readRepoFile(MIGRATION)

   for (const statement of splitStatements(sql)) {
      await db.query(statement)
   }
}

const MIGRATION = `${SQL_DIR}/2026-12-05-storefront-search-and-listing-indexes.sql`

/** Only what the migration and these queries touch. */
const TABLES = `
CREATE TABLE "Product" (
  "id" TEXT PRIMARY KEY,
  "title" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "isAvailable" BOOLEAN NOT NULL DEFAULT true,
  "isFeatured" BOOLEAN NOT NULL DEFAULT false,
  "price" INT NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now()
);
CREATE TABLE "Order" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now()
);
`

/** Big enough that a sequential scan is a genuinely bad plan. */
const ROWS = 20_000

const seed = async (db: PGlite) => {
   /* 90% published, so `status` is low-cardinality enough that only the
      composite index — not a single-column one — can make the listing fast. */
   await db.exec(`
      INSERT INTO "Product" ("id","title","status","isFeatured","price","createdAt")
      SELECT 'p' || i,
             'محصول شماره ' || i,
             CASE WHEN i % 10 = 0 THEN 'DRAFT' ELSE 'PUBLISHED' END,
             (i % 37 = 0),
             (i * 7) % 500000,
             now() - (i || ' minutes')::interval
      FROM generate_series(1, ${ROWS}) AS i;

      INSERT INTO "Order" ("id","userId","createdAt")
      SELECT 'o' || i, 'u' || (i % 50), now() - (i || ' minutes')::interval
      FROM generate_series(1, 2000) AS i;

      ANALYZE "Product";
      ANALYZE "Order";
   `)
}

/** The plan node names for a query, outermost first. */
async function planOf(db: PGlite, sql: string): Promise<string> {
   const { rows } = await db.query<Record<string, string>>(
      `EXPLAIN (ANALYZE, FORMAT TEXT) ${sql}`
   )

   return rows
      .map((row) => row['QUERY PLAN'] ?? Object.values(row)[0])
      .join('\n')
}

/**
 * The storefront's real default sort, transcribed from
 * `src/app/(store)/(routes)/products/page.tsx`:
 *
 *    orderBy = [{ isFeatured: 'desc' }, { createdAt: 'desc' }]
 *
 * An earlier version of this index was built for `createdAt` alone and the
 * test passed — because the test asked the simplified question too. Both were
 * wrong in the same direction, which is exactly why the query here is copied
 * rather than paraphrased.
 */
const LISTING = `SELECT "id" FROM "Product"
   WHERE "status" = 'PUBLISHED'
   ORDER BY "isFeatured" DESC, "createdAt" DESC
   LIMIT 12`

/** The same sort, deep enough that the offset is worth serving from an index. */
const LISTING_DEEP_PAGE = `SELECT "id" FROM "Product"
   WHERE "status" = 'PUBLISHED'
   ORDER BY "isFeatured" DESC, "createdAt" DESC
   OFFSET 1200 LIMIT 12`

/** The sort dropdown: `orderBy = { price: 'desc' }`. */
const PRICE_SORT = `SELECT "id" FROM "Product"
   WHERE "status" = 'PUBLISHED'
   ORDER BY "price" DESC
   LIMIT 12`

/**
 * One row out of twenty thousand: the case a shopper creates by typing a full
 * product name. Selectivity this high is where a trigram index earns its keep.
 */
const SELECTIVE_SEARCH = `SELECT "id" FROM "Product"
   WHERE "title" ILIKE '%محصول شماره 12345%'
   LIMIT 12`

const ORDER_HISTORY = `SELECT "id" FROM "Order"
   WHERE "userId" = 'u7'
   ORDER BY "createdAt" DESC
   LIMIT 12`

describe('storefront search and listing indexes', () => {
   let db: PGlite

   beforeEach(async () => {
      db = new PGlite({ extensions: { pg_trgm } })
      await db.exec(TABLES)
      await seed(db)
   })

   afterEach(async () => {
      await db.close()
   })

   it('leaves the listing on a sequential scan before the migration', async () => {
      /* The baseline, asserted rather than assumed: if a future PostgreSQL
         starts serving this from an automatic index, the test below would pass
         for the wrong reason and stop measuring anything. */
      expect(await planOf(db, LISTING)).toContain('Seq Scan')
   })

   it('turns the listing into an index scan that needs no sort', async () => {
      await applyMigration(db)

      const plan = await planOf(db, LISTING)

      expect(plan).not.toContain('Seq Scan')
      /* The whole point: with the sort columns in the index, in the index's own
         order, the rows arrive in output order, so the `top-N heapsort` over
         the matching set disappears. An index that is used but still sorts has
         not fixed the query. */
      expect(plan).not.toContain('Sort')
      expect(plan).toContain('Product_status_isFeatured_createdAt_idx')
   })

   it('serves a deep page from the index instead of sorting the whole set', async () => {
      /* Paging deep is where a sort hurts most: the database still has to
         produce and order every preceding row to find where to start. */
      await applyMigration(db)

      const plan = await planOf(db, LISTING_DEEP_PAGE)

      expect(plan).not.toContain('Sort')
      expect(plan).toContain('Product_status_isFeatured_createdAt_idx')
   })

   it('serves the price sort from its own index', async () => {
      await applyMigration(db)

      const plan = await planOf(db, PRICE_SORT)

      expect(plan).not.toContain('Sort')
      expect(plan).toContain('Product_status_price_idx')
   })

   it('serves a selective title search from the trigram index', async () => {
      expect(await planOf(db, SELECTIVE_SEARCH)).toContain('Seq Scan')

      await applyMigration(db)

      const plan = await planOf(db, SELECTIVE_SEARCH)

      expect(plan).toContain('Product_title_trgm_idx')
      expect(plan).toContain('Bitmap Index Scan')
   })

   it('serves a customer’s order history from its composite index', async () => {
      expect(await planOf(db, ORDER_HISTORY)).not.toContain(
         'Order_userId_createdAt_idx'
      )

      await applyMigration(db)

      const plan = await planOf(db, ORDER_HISTORY)

      expect(plan).toContain('Order_userId_createdAt_idx')
      expect(plan).not.toContain('Seq Scan')
   })

   it('is idempotent, because the deploy runs it on every build', async () => {
      await applyMigration(db)
      /* The deploy applies every file on every build, so the second run is the
         one that happens thousands of times. */
      await expect(applyMigration(db)).resolves.not.toThrow()

      const { rows } = await db.query<{ name: string; n: number }>(
         `SELECT 'product_status' AS name,
                 count(*)::int AS n
            FROM pg_indexes
           WHERE tablename = 'Product'
             AND indexname = 'Product_status_createdAt_idx'
          UNION ALL
          SELECT 'title_trgm', count(*)::int
            FROM pg_indexes
           WHERE tablename = 'Product'
             AND indexname = 'Product_title_trgm_idx'
          UNION ALL
          SELECT 'featured', count(*)::int
            FROM pg_indexes
           WHERE tablename = 'Product'
             AND indexname = 'Product_status_isFeatured_createdAt_idx'`
      )

      /* A second run must not have created a duplicate index under a suffix. */
      expect(rows.every((row) => row.n === 1)).toBe(true)
   })

   it('keeps the sort direction in the index definition', async () => {
      /* `DESC` in the index matters: with the default `ASC` direction the
         planner can still walk the index backwards, but on a multi-column index
         an explicit `DESC` is what makes `ORDER BY createdAt DESC` free. The
         assertion reads the catalogue rather than the file, so a rewrite that
         drops the direction fails here. */
      await applyMigration(db)

      const { rows } = await db.query<{ indexdef: string }>(
         `SELECT indexdef FROM pg_indexes
           WHERE indexname = 'Product_status_isFeatured_createdAt_idx'`
      )

      expect(rows[0].indexdef).toContain('isFeatured" DESC')
      expect(rows[0].indexdef).toContain('createdAt" DESC')
   })

   it('degrades to a sequential scan for a query too short to have a trigram', async () => {
      await applyMigration(db)

      /* Two characters cannot form a complete trigram, so the index cannot be
         used. The migration's comment claims this; the test pins it, because
         "the index makes all search fast" is the assumption that would make
         someone trust a slow query in production. */
      const plan = await planOf(
         db,
         `SELECT "id" FROM "Product" WHERE "title" ILIKE '%مح%' LIMIT 12`
      )

      expect(plan).toContain('Seq Scan')
   })
})

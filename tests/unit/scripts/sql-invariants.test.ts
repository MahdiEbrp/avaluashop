import { readFile } from 'node:fs/promises'

import { PGlite } from '@electric-sql/pglite'

import { ROOT, SQL_DIR } from '../../../scripts/list-sql.mjs'
import { splitStatements } from '../../../scripts/split-sql.mjs'

/**
 * Runs a real migration against a real PostgreSQL.
 *
 * `prisma/sql/` is applied to production on every deploy, before `next build`,
 * under `set -euo pipefail` — a statement that raises stops the release. Unit
 * tests that only read the file as text cannot catch the failure that matters
 * most: a constraint added to a table whose existing rows violate it. That
 * exact bug shipped once during review (a `CHECK (percent <= 100)` against a
 * coupon stored as `150`), so the suite now executes the file.
 *
 * `@electric-sql/pglite` is PostgreSQL compiled to WebAssembly, so the embedded
 * engine parses and enforces the same DDL, CHECK constraints and PL/pgSQL the
 * production server does, with no container or service to start. It is a
 * `devDependency` for this file alone.
 */
/**
 * Every path handed to this helper is built from `ROOT` — this file's own
 * location — plus a literal under `prisma/sql`, so it cannot leave the repo.
 */
// eslint-disable-next-line security/detect-non-literal-fs-filename -- repo-relative paths built from this file's location
const readRepoFile = (path: string) => readFile(path, 'utf8')

const INVARIANTS = `${SQL_DIR}/2026-12-05-money-and-stock-invariants.sql`

/**
 * The subset of the production schema these constraints touch. Column types
 * match `prisma/schema.prisma`; only what the migration reads is declared.
 */
const BASE_TABLES = `
CREATE TABLE "Product" (
  "id" TEXT PRIMARY KEY,
  "price" INT NOT NULL DEFAULT 100,
  "discount" INT NOT NULL DEFAULT 0,
  "stock" INT NOT NULL DEFAULT 0
);
CREATE TABLE "ProductVariant" (
  "id" TEXT PRIMARY KEY,
  "productId" TEXT NOT NULL,
  "price" INT,
  "discount" INT,
  "stock" INT NOT NULL DEFAULT 0
);
CREATE TABLE "CartItem" (
  "id" TEXT PRIMARY KEY,
  "count" INT NOT NULL
);
CREATE TABLE "DiscountCode" (
  "id" TEXT PRIMARY KEY,
  "percent" INT NOT NULL,
  "startDate" TIMESTAMP NOT NULL,
  "endDate" TIMESTAMP NOT NULL
);
CREATE TABLE "AttributeDefinition" ("id" TEXT PRIMARY KEY);
CREATE TABLE "AttributeOption" (
  "id" TEXT PRIMARY KEY,
  "definitionId" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "value" TEXT NOT NULL
);
CREATE TABLE "ProductAttributeValue" (
  "id" TEXT PRIMARY KEY,
  "productId" TEXT NOT NULL,
  "definitionId" TEXT NOT NULL,
  "valueText" TEXT,
  "valueNumber" DOUBLE PRECISION,
  "valueBoolean" BOOLEAN,
  "valueDate" TIMESTAMP,
  "optionId" TEXT
);
`

/**
 * One row per violation class the migration is supposed to repair. The values
 * are the ones that reach production: the product API accepts any `discount`
 * up to `MAX_TOMAN` independent of `price`, and negative stock predates the
 * Zod floor.
 */
const DIRTY_ROWS = `
INSERT INTO "Product" ("id","price","discount","stock") VALUES
  ('p-neg-stock', 100,   0, -5),
  ('p-over-disc', 100, 250,  3),
  ('p-neg-disc',  100, -10,  3),
  ('p-clean',     100,  40,  7);
INSERT INTO "ProductVariant" ("id","productId","price","discount","stock") VALUES
  ('v-neg',         'p-clean',  100,  0, -2),
  ('v-over',        'p-clean',  100, 300,  1),
  ('v-inherit-over','p-clean', NULL, 500,  1),
  ('v-clean',       'p-clean', NULL,  20,  4);
INSERT INTO "CartItem" ("id","count") VALUES ('c-zero', 0), ('c-neg', -3), ('c-ok', 2);
INSERT INTO "DiscountCode" ("id","percent","startDate","endDate") VALUES
  ('d-pct',    150, '2026-01-01', '2026-02-01'),
  ('d-window',  10, '2026-02-01', '2026-01-01'),
  ('d-ok',      10, '2026-01-01', '2026-02-01');
INSERT INTO "AttributeDefinition" ("id") VALUES ('def-color'), ('def-memory');
INSERT INTO "AttributeOption" ("id","definitionId","label","value") VALUES
  ('opt-black',  'def-color',  'مشکی',  'black'),
  ('opt-256gb',  'def-memory', '۲۵۶GB', '256gb');
`

async function applyMigration(db: PGlite, file: string) {
   const sql = await readRepoFile(`${ROOT}${file}`)
   for (const statement of splitStatements(sql)) {
      await db.query(statement)
   }
}

async function freshDatabase() {
   const db = new PGlite()
   await db.exec(BASE_TABLES)
   await db.exec(DIRTY_ROWS)
   return db
}

/**
 * Assert one write is refused. Fresh tables per case: a violated constraint
 * aborts the transaction, and the cases are independent, so sharing a database
 * would couple them.
 */
async function expectRejectedByCheck(statement: string) {
   const probe = await freshDatabase()
   try {
      await applyMigration(probe, INVARIANTS)
      await expect(probe.exec(statement)).rejects.toThrow(/check constraint/)
   } finally {
      await probe.close()
   }
}

describe('2026-12-05 money and stock invariants, executed on PostgreSQL', () => {
   let db: PGlite

   beforeAll(async () => {
      db = await freshDatabase()
      await applyMigration(db, INVARIANTS)
   })

   afterAll(async () => {
      await db.close()
   })

   describe('repairs the rows that already exist', () => {
      it('clamps negative stock to zero instead of deleting the product', async () => {
         const { rows } = await db.query<{ stock: number }>(
            `SELECT "stock" FROM "Product" WHERE "id" = 'p-neg-stock'`
         )

         expect(rows[0].stock).toBe(0)
      })

      it('clamps an over-discount to the price, matching what the shop displays', async () => {
         /* `effectivePriceAndDiscount` reads `min(discount, price)`, so the
            storefront already showed 100 — the column now agrees with it. */
         const { rows } = await db.query<{ discount: number }>(
            `SELECT "discount" FROM "Product" WHERE "id" = 'p-over-disc'`
         )

         expect(rows[0].discount).toBe(100)
      })

      it('raises a negative discount to zero', async () => {
         const { rows } = await db.query<{ discount: number }>(
            `SELECT "discount" FROM "Product" WHERE "id" = 'p-neg-disc'`
         )

         expect(rows[0].discount).toBe(0)
      })

      it('leaves conforming rows untouched', async () => {
         const { rows } = await db.query(
            `SELECT "price","discount","stock" FROM "Product" WHERE "id" = 'p-clean'`
         )

         expect(rows[0]).toEqual({ price: 100, discount: 40, stock: 7 })
      })

      it('clamps a variant discount against its own overridden price', async () => {
         const { rows } = await db.query<{ discount: number }>(
            `SELECT "discount" FROM "ProductVariant" WHERE "id" = 'v-over'`
         )

         expect(rows[0].discount).toBe(100)
      })

      it('clamps an inherited variant discount against the PRODUCT price', async () => {
         /* `price IS NULL` means "inherit the product price", so 500 is judged
            against 100, not left alone because the variant has no price. */
         const { rows } = await db.query<{ discount: number }>(
            `SELECT "discount" FROM "ProductVariant" WHERE "id" = 'v-inherit-over'`
         )

         expect(rows[0].discount).toBe(100)
      })

      it('clamps negative variant stock to zero', async () => {
         const { rows } = await db.query<{ stock: number }>(
            `SELECT "stock" FROM "ProductVariant" WHERE "id" = 'v-neg'`
         )

         expect(rows[0].stock).toBe(0)
      })

      it('deletes unpurchasable cart lines rather than storing an invalid count', async () => {
         const { rows } = await db.query<{ id: string }>(
            `SELECT "id" FROM "CartItem" ORDER BY "id"`
         )

         expect(rows.map((row) => row.id)).toEqual(['c-ok'])
      })

      it('clamps a coupon percentage into 0-100', async () => {
         const { rows } = await db.query<{ percent: number }>(
            `SELECT "percent" FROM "DiscountCode" WHERE "id" = 'd-pct'`
         )

         expect(rows[0].percent).toBe(100)
      })

      it('gives an inverted coupon window a positive duration', async () => {
         const { rows } = await db.query<{ ordered: boolean }>(
            `SELECT "endDate" > "startDate" AS ordered
             FROM "DiscountCode" WHERE "id" = 'd-window'`
         )

         expect(rows[0].ordered).toBe(true)
      })
   })

   describe('specification values', () => {
      it('rejects a row that fills two value columns', async () => {
         const probe = await freshDatabase()
         try {
            await applyMigration(probe, INVARIANTS)

            /* The facet builder reads text and number facets from different
               columns, so a two-value row would answer two queries with two
               different values for one attribute. */
            await expect(
               probe.exec(
                  `INSERT INTO "ProductAttributeValue"
                     ("id","productId","definitionId","valueText","valueNumber")
                   VALUES ('pav-1','p-clean','def-memory','۲۵۶GB',256)`
               )
            ).rejects.toThrow(/check constraint/)
         } finally {
            await probe.close()
         }
      })

      it('rejects a row that fills no value column', async () => {
         const probe = await freshDatabase()
         try {
            await applyMigration(probe, INVARIANTS)

            await expect(
               probe.exec(
                  `INSERT INTO "ProductAttributeValue"
                     ("id","productId","definitionId")
                   VALUES ('pav-2','p-clean','def-memory')`
               )
            ).rejects.toThrow(/check constraint/)
         } finally {
            await probe.close()
         }
      })

      it('rejects an option that belongs to a different definition', async () => {
         const probe = await freshDatabase()
         try {
            await applyMigration(probe, INVARIANTS)

            /* 'opt-black' is a colour; storing it under the memory definition
               is the mismatch the composite key exists to stop. */
            await expect(
               probe.exec(
                  `INSERT INTO "ProductAttributeValue"
                     ("id","productId","definitionId","optionId")
                   VALUES ('pav-3','p-clean','def-memory','opt-black')`
               )
            ).rejects.toThrow(/foreign key/)
         } finally {
            await probe.close()
         }
      })

      it('accepts a matching option and a single scalar value', async () => {
         const probe = await freshDatabase()
         try {
            await applyMigration(probe, INVARIANTS)

            await probe.exec(`
               INSERT INTO "ProductAttributeValue"
                 ("id","productId","definitionId","optionId")
               VALUES ('pav-ok','p-clean','def-color','opt-black');
               INSERT INTO "ProductAttributeValue"
                 ("id","productId","definitionId","valueText")
               VALUES ('pav-text','p-clean','def-memory','۲۵۶GB');
            `)

            const { rows } = await probe.query<{ count: number }>(
               `SELECT count(*)::int AS count FROM "ProductAttributeValue"`
            )
            expect(rows[0].count).toBe(2)
         } finally {
            await probe.close()
         }
      })
   })

   describe('rejects new bad writes', () => {
      it.each([
         ['negative product stock', `UPDATE "Product" SET "stock" = -1 WHERE "id" = 'p-clean'`],
         ['product discount above price', `UPDATE "Product" SET "discount" = 101 WHERE "id" = 'p-clean'`],
         ['negative product discount', `UPDATE "Product" SET "discount" = -1 WHERE "id" = 'p-clean'`],
         ['zero product price', `UPDATE "Product" SET "price" = 0, "discount" = 0 WHERE "id" = 'p-clean'`],
         ['negative variant stock', `UPDATE "ProductVariant" SET "stock" = -1 WHERE "id" = 'v-clean'`],
         ['variant discount above its price', `UPDATE "ProductVariant" SET "discount" = 301 WHERE "id" = 'v-over'`],
         ['variant discount of zero on a variant price', `UPDATE "ProductVariant" SET "price" = 50, "discount" = 51 WHERE "id" = 'v-clean'`],
         ['zero cart count', `UPDATE "CartItem" SET "count" = 0 WHERE "id" = 'c-ok'`],
         ['coupon percentage above 100', `UPDATE "DiscountCode" SET "percent" = 101 WHERE "id" = 'd-ok'`],
         ['coupon window with equal bounds', `UPDATE "DiscountCode" SET "endDate" = "startDate" WHERE "id" = 'd-ok'`],
      ])('rejects %s', async (_label, statement) => {
         await expectRejectedByCheck(statement)
      })
   })

   describe('accepts the legal edge cases', () => {
      it('allows a discount exactly equal to the price', async () => {
         const probe = await freshDatabase()
         try {
            await applyMigration(probe, INVARIANTS)

            /* 100% off is a giveaway, not a bug — the read path resolves it to
               a zero payable and the checkout handles that. Only `>` is
               illegal, and the constraint must not be one Toman too strict. */
            const result = await probe.query<{ discount: number }>(
               `UPDATE "Product" SET "discount" = 100 WHERE "id" = 'p-clean'
                RETURNING "discount"`
            )

            expect(result.rows[0].discount).toBe(100)
         } finally {
            await probe.close()
         }
      })

      it('allows a variant with no price and no discount overrides', async () => {
         const probe = await freshDatabase()
         try {
            await applyMigration(probe, INVARIANTS)

            const result = await probe.query(
               `UPDATE "ProductVariant" SET "price" = NULL, "discount" = NULL
                WHERE "id" = 'v-clean' RETURNING "price", "discount"`
            )

            expect(result.rows[0]).toEqual({ price: null, discount: null })
         } finally {
            await probe.close()
         }
      })
   })

   it('is idempotent: applying it twice is a no-op, not an error', async () => {
      const probe = await freshDatabase()
      try {
         await applyMigration(probe, INVARIANTS)
         await expect(applyMigration(probe, INVARIANTS)).resolves.toBeUndefined()

         /* Still enforced after the second run. */
         await expect(
            probe.exec(`UPDATE "Product" SET "stock" = -1 WHERE "id" = 'p-clean'`)
         ).rejects.toThrow(/check constraint/)
      } finally {
         await probe.close()
      }
   })

   it('repairs BEFORE adding constraints, so a dirty database can be released', async () => {
      const sql = await readRepoFile(`${ROOT}${INVARIANTS}`)
      const statements = splitStatements(sql)
      const firstConstraint = statements.findIndex((statement) =>
         statement.includes('ADD CONSTRAINT')
      )
      /* The bug this guards: a CHECK added before its repair aborts the deploy
         on the very rows the repair exists to fix. */
      let lastRepairIndex = -1
      for (const [index, statement] of statements.entries()) {
         if (/^(UPDATE|DELETE)\s/i.test(statement.trim())) lastRepairIndex = index
      }

      expect(lastRepairIndex).toBeGreaterThanOrEqual(0)
      expect(firstConstraint).toBeGreaterThan(lastRepairIndex)
   })
})

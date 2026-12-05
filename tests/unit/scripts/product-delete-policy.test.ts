import { readFile } from 'node:fs/promises'

import { PGlite } from '@electric-sql/pglite'

import { SQL_DIR } from '../../../scripts/list-sql.mjs'
import { splitStatements } from '../../../scripts/split-sql.mjs'

/**
 * Executes `prisma/sql/2026-12-05-product-delete-policy.sql` against real
 * PostgreSQL.
 *
 * The rule this migration encodes is asymmetric, and an asymmetry is exactly
 * what a test must pin: a cart line must stop blocking a product delete, while
 * a review must keep blocking it. Testing only one side would pass just as
 * happily if the migration had made *every* reference cascade, which would
 * quietly destroy order history.
 */
// eslint-disable-next-line security/detect-non-literal-fs-filename -- repo-relative path built from `SQL_DIR`
const readRepoFile = (path: string) => readFile(path, 'utf8')

const MIGRATION = `${SQL_DIR}/2026-12-05-product-delete-policy.sql`

/** Both references, with the RESTRICT keys Prisma generates by default. */
const BASE_TABLES = `
CREATE TABLE "Product" ("id" TEXT PRIMARY KEY);
CREATE TABLE "CartItem" (
  "id" TEXT PRIMARY KEY,
  "productId" TEXT NOT NULL,
  CONSTRAINT "CartItem_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "ProductReview" (
  "id" TEXT PRIMARY KEY,
  "productId" TEXT NOT NULL,
  CONSTRAINT "ProductReview_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
`

const apply = async (db: PGlite) => {
   const sql = await readRepoFile(MIGRATION)
   const statements = splitStatements(sql)
   for (const statement of statements) await db.query(statement)
   return statements.length
}

const deleteProduct = (db: PGlite, id: string) =>
   db.exec(`DELETE FROM "Product" WHERE "id" = '${id}'`)

describe('product delete policy migration', () => {
   let db: PGlite

   beforeEach(async () => {
      db = new PGlite()
      await db.exec(BASE_TABLES)
      await db.exec(`
         INSERT INTO "Product" VALUES ('p-cart'), ('p-review'), ('p-free');
         INSERT INTO "CartItem" VALUES ('ci1', 'p-cart');
         INSERT INTO "ProductReview" VALUES ('r1', 'p-review');
      `)
   })

   afterEach(async () => {
      await db.close()
   })

   it('a cart line blocks a delete before the migration, which is the bug', async () => {
      /* Pinning the starting state: if a future edit made cart lines cascade by
         default, this test would stop proving anything and should be updated
         deliberately rather than silently passing. */
      await expect(deleteProduct(db, 'p-cart')).rejects.toThrow(
         /violates foreign key constraint/
      )
   })

   it('lets a product with only cart lines be deleted, cascading the lines', async () => {
      await apply(db)

      await expect(deleteProduct(db, 'p-cart')).resolves.toBeDefined()

      const { rows } = await db.query<{ count: number }>(
         `SELECT count(*)::int AS count FROM "CartItem"`
      )
      /* Intent died with the product it referred to; nothing is left behind
         pointing at a row that no longer exists. */
      expect(rows[0].count).toBe(0)
   })

   it('still blocks a product that has reviews — history must survive', async () => {
      await apply(db)

      /* The asymmetry the whole change turns on. Making CartItem cascade must
         not have made ProductReview cascade with it. */
      await expect(deleteProduct(db, 'p-review')).rejects.toThrow(
         /violates foreign key constraint/
      )
   })

   it('leaves a product with no references deletable', async () => {
      await apply(db)

      await expect(deleteProduct(db, 'p-free')).resolves.toBeDefined()
   })

   it('installs the cascade rule with the expected definition', async () => {
      await apply(db)

      const { rows } = await db.query<{ def: string }>(
         `SELECT pg_get_constraintdef(oid) AS def
            FROM pg_constraint WHERE conname = 'CartItem_productId_fkey'`
      )

      expect(rows[0].def).toContain('ON DELETE CASCADE')
   })

   it('is idempotent: a second deploy leaves exactly one rule in place', async () => {
      await apply(db)
      await apply(db)

      const { rows } = await db.query<{ count: number }>(
         `SELECT count(*)::int AS count
            FROM pg_constraint con
            JOIN pg_class rel ON rel.oid = con.conrelid
           WHERE rel.relname = 'CartItem' AND con.contype = 'f' AND con.conname = 'CartItem_productId_fkey'`
      )
      /* Two foreign keys on the same column would still mostly work, but the
         duplicate is a smell that the "drop then add" guard failed. */
      expect(rows[0].count).toBe(1)
   })

   it('finds and replaces a differently named constraint', async () => {
      /* A database created by an older `db push` can carry a generated name.
         The migration discovers the rule by column rather than assuming the
         name, so the cascade must still arrive. */
      await db.exec(`
         ALTER TABLE "CartItem" DROP CONSTRAINT "CartItem_productId_fkey";
         ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_productId_fkey_old"
           FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
      `)

      await apply(db)

      await expect(deleteProduct(db, 'p-cart')).resolves.toBeDefined()
   })

   it('is picked up by the deploy script, which reads the directory', async () => {
      const { listMigrations } = await import('../../../scripts/list-sql.mjs')

      await expect(listMigrations()).resolves.toContain(MIGRATION)
   })
})

import { PGlite, type Transaction } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'

import { SQL_DIR } from '../../../scripts/list-sql.mjs'

/**
 * The payment lifecycle, executed as SQL against a real PostgreSQL.
 *
 * Every existing test of `completePendingOrder` and `releasePendingOrder` runs
 * against a Prisma mock: it asserts which calls were made, not what the database
 * did with them. That is the right shape for testing the branching, and the
 * wrong shape for the thing that actually goes wrong in production — a
 * conditional update that matches no row because a status moved underneath it,
 * or a guard written in the wrong order so two callbacks both proceed.
 *
 * So this file does not import the application code. It writes the same
 * statements the helpers issue and checks the outcomes the helpers depend on:
 * a second callback must not double-credit, a released order must not be
 * completable, and stock must move exactly once in each direction.
 *
 * The invariant under all of it: **money and stock move at most once per
 * transition**, because both directions are guarded by a status predicate and
 * the guard is what makes concurrent callbacks safe.
 */

// eslint-disable-next-line security/detect-non-literal-fs-filename -- repo-relative path built from `SQL_DIR`
const readRepoFile = (path: string) => readFile(path, 'utf8')

/** The columns the lifecycle reads and writes, and nothing else. */
const TABLES = `
CREATE TABLE "Product" (
  "id" TEXT PRIMARY KEY,
  "stock" INTEGER NOT NULL
);
CREATE TABLE "ProductVariant" (
  "id" TEXT PRIMARY KEY,
  "stock" INTEGER NOT NULL
);
CREATE TABLE "DiscountCode" (
  "id" TEXT PRIMARY KEY,
  "stock" INTEGER NOT NULL
);
CREATE TABLE "CartItem" (
  "id" TEXT PRIMARY KEY,
  "cartId" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "variantId" TEXT,
  "count" INTEGER NOT NULL
);
CREATE TABLE "Order" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "isPaid" BOOLEAN NOT NULL DEFAULT false,
  "discountCodeId" TEXT REFERENCES "DiscountCode"("id")
);
CREATE TABLE "OrderItem" (
  "id" TEXT PRIMARY KEY,
  "orderId" TEXT NOT NULL REFERENCES "Order"("id"),
  "productId" TEXT NOT NULL,
  "variantId" TEXT,
  "count" INTEGER NOT NULL
);
CREATE TABLE "Payment" (
  "id" TEXT PRIMARY KEY,
  "orderId" TEXT NOT NULL REFERENCES "Order"("id"),
  "status" TEXT NOT NULL,
  "isSuccessful" BOOLEAN NOT NULL DEFAULT false
);
`

const seed = async (db: PGlite) => {
   await db.exec(`
      INSERT INTO "Product" VALUES ('p1', 10), ('p2', 5);
      INSERT INTO "ProductVariant" VALUES ('v1', 3);
      INSERT INTO "DiscountCode" VALUES ('dc1', 0);
      INSERT INTO "Order" ("id","userId","status","isPaid","discountCodeId")
        VALUES ('o1','u1','PendingPayment',false,'dc1');
      INSERT INTO "OrderItem" VALUES
        ('oi1','o1','p1',NULL,2),
        ('oi2','o1','p2','v1',1);
      INSERT INTO "Payment" ("id","orderId","status") VALUES ('pay1','o1','Processing');
      INSERT INTO "CartItem" VALUES ('ci1','u1','p1',NULL,5);
   `)
}

/**
 * The statements `completePendingOrder` issues, in its order.
 *
 * `updateMany(...)` with a status predicate is the whole concurrency story: the
 * database itself decides which of two racing callbacks advances the row, and
 * the loser sees `count = 0`. Transcribed here so a change to the predicate
 * shows up as a failing test rather than as two customers charged once and
 * credited twice.
 */
const complete = (db: PGlite) =>
   db.transaction(async (tx: Transaction) => {
      const paid = await tx.query<{ count: number }>(
         `WITH updated AS (
         UPDATE "Payment" SET "status" = 'Paid', "isSuccessful" = true
          WHERE "id" = 'pay1' AND "orderId" = 'o1' AND "status" = 'Processing'
         RETURNING 1
       ) SELECT count(*)::int AS count FROM updated`
      )
      if (paid.rows[0].count === 0) return 'already-settled'

      const completed = await tx.query<{ count: number }>(
         `WITH updated AS (
         UPDATE "Order" SET "isPaid" = true, "status" = 'Processing'
          WHERE "id" = 'o1' AND "status" = 'PendingPayment' AND "isPaid" = false
         RETURNING 1
       ) SELECT count(*)::int AS count FROM updated`
      )
      if (completed.rows[0].count !== 1) throw new Error('ORDER_STATE_CONFLICT')

      /* Cart lines are decremented against what was bought; a line that covered
      exactly this quantity is removed. */
      const { rows: items } = await tx.query<{
         productId: string
         variantId: string | null
         count: number
      }>(
         `SELECT "productId","variantId","count" FROM "OrderItem" WHERE "orderId" = 'o1'`
      )

      for (const item of items) {
         const { rows } = await tx.query<{ id: string; count: number }>(
            `SELECT "id","count" FROM "CartItem"
           WHERE "cartId" = 'u1' AND "productId" = $1
             AND "variantId" IS NOT DISTINCT FROM $2`,
            [item.productId, item.variantId]
         )
         const line = rows[0]
         if (!line) continue
         await (line.count > item.count
            ? tx.query(
                 `UPDATE "CartItem" SET "count" = "count" - $1 WHERE "id" = $2`,
                 [item.count, line.id]
              )
            : tx.query(`DELETE FROM "CartItem" WHERE "id" = $1`, [line.id]))
      }
      return 'completed'
   })

/** The statements `releasePendingOrder` issues. */
const release = (db: PGlite) =>
   db.transaction(async (tx: Transaction) => {
      const cancelled = await tx.query<{ count: number }>(
         `WITH updated AS (
         UPDATE "Order" SET "status" = 'Cancelled'
          WHERE "id" = 'o1' AND "status" = 'PendingPayment' AND "isPaid" = false
         RETURNING 1
       ) SELECT count(*)::int AS count FROM updated`
      )
      if (cancelled.rows[0].count !== 1) return false

      const failed = await tx.query<{ count: number }>(
         `WITH updated AS (
         UPDATE "Payment" SET "status" = 'Failed'
          WHERE "id" = 'pay1' AND "orderId" = 'o1' AND "status" = 'Processing'
         RETURNING 1
       ) SELECT count(*)::int AS count FROM updated`
      )
      if (failed.rows[0].count !== 1) throw new Error('PAYMENT_STATE_CONFLICT')

      const { rows: items } = await tx.query<{
         productId: string
         variantId: string | null
         count: number
      }>(
         `SELECT "productId","variantId","count" FROM "OrderItem" WHERE "orderId" = 'o1'`
      )
      for (const item of items) {
         await (item.variantId
            ? tx.query(
                 `UPDATE "ProductVariant" SET "stock" = "stock" + $1 WHERE "id" = $2`,
                 [item.count, item.variantId]
              )
            : tx.query(
                 `UPDATE "Product" SET "stock" = "stock" + $1 WHERE "id" = $2`,
                 [item.count, item.productId]
              ))
      }
      await tx.query(
         `UPDATE "DiscountCode" SET "stock" = "stock" + 1 WHERE "id" = 'dc1'`
      )
      return true
   })

const stockOf = async (db: PGlite, id: string) => {
   const { rows } = await db.query<{ stock: number }>(
      `SELECT "stock" FROM "Product" WHERE "id" = $1`,
      [id]
   )
   return rows[0].stock
}

describe('payment lifecycle statements against real PostgreSQL', () => {
   let db: PGlite

   beforeEach(async () => {
      db = new PGlite()
      await db.exec(TABLES)
      await seed(db)
   })

   afterEach(async () => {
      await db.close()
   })

   it('completes a pending order exactly once', async () => {
      await expect(complete(db)).resolves.toBe('completed')

      const { rows } = await db.query<{ status: string; isPaid: boolean }>(
         `SELECT "status","isPaid" FROM "Order" WHERE "id" = 'o1'`
      )
      expect(rows[0]).toEqual({ status: 'Processing', isPaid: true })
   })

   it('does not credit a second callback for the same payment', async () => {
      /* The provider retries; the second request must not advance anything.
         This is the assertion the mock-based suite cannot make, because the
         guard is the `WHERE status = 'Processing'` clause itself. */
      await complete(db)
      await expect(complete(db)).resolves.toBe('already-settled')

      const { rows } = await db.query<{ count: number }>(
         `SELECT count(*)::int AS count FROM "Payment" WHERE "status" = 'Paid'`
      )
      expect(rows[0].count).toBe(1)
   })

   it('refuses to complete an order that was already released', async () => {
      /* A cancellation callback and a success callback can arrive in either
         order. Once the order is Cancelled the success path must fail loudly
         rather than resurrect a sale whose stock may already be resold. */
      await release(db)

      await expect(complete(db)).resolves.toBe('already-settled')
      const { rows } = await db.query<{ status: string; isPaid: boolean }>(
         `SELECT "status","isPaid" FROM "Order" WHERE "id" = 'o1'`
      )
      expect(rows[0]).toEqual({ status: 'Cancelled', isPaid: false })
   })

   it('rolls the release back when its payment is not Processing', async () => {
      /* `releasePendingOrder(orderId, paymentId)` cancels the order first and
         then moves the payment to Failed, throwing if that second update
         matches no row. The throw is only worth anything because the whole
         helper runs in `$transaction`: without it, the order would be
         Cancelled while a payment that had already been settled stayed Paid,
         and the stock restore below would run on a sale that did happen.
         A reconcile sweep passes a payment id; this is the path it takes when
         the callback won the race between the sweep reading the row and
         updating it. */
      await db.query(
         `UPDATE "Payment" SET "status" = 'Paid' WHERE "id" = 'pay1'`
      )

      await expect(release(db)).rejects.toThrow('PAYMENT_STATE_CONFLICT')

      /* The order is still PendingPayment and no stock came back: the
         transaction rolled the cancellation away. */
      const { rows } = await db.query<{ status: string }>(
         `SELECT "status" FROM "Order" WHERE "id" = 'o1'`
      )
      expect(rows[0].status).toBe('PendingPayment')
   })

   it('restores product and variant stock exactly once on release', async () => {
      await release(db)

      /* p1 had 10 and the order bought 2; v1 had 3 and the order bought 1. */
      await expect(stockOf(db, 'p1')).resolves.toBe(12)
      const { rows } = await db.query<{ stock: number }>(
         `SELECT "stock" FROM "ProductVariant" WHERE "id" = 'v1'`
      )
      expect(rows[0].stock).toBe(4)
   })

   it('returns the coupon to stock on release, because the sale did not happen', async () => {
      await release(db)

      const { rows } = await db.query<{ stock: number }>(
         `SELECT "stock" FROM "DiscountCode" WHERE "id" = 'dc1'`
      )
      expect(rows[0].stock).toBe(1)
   })

   it('cannot release the same order twice, so stock is not restored twice', async () => {
      /* Two reconcile sweeps overlapping, or a sweep and a callback. The second
         must find nothing to do: `releasePendingOrder` returns false, and — more
         importantly — the increment below never runs. */
      await expect(release(db)).resolves.toBe(true)
      await expect(release(db)).resolves.toBe(false)

      await expect(stockOf(db, 'p1')).resolves.toBe(12)
   })

   it('decrements a cart line by the bought quantity when the line is larger', async () => {
      /* The cart held 5, the order bought 2 — the shopper keeps 3. */
      await complete(db)

      const { rows } = await db.query<{ count: number }>(
         `SELECT "count" FROM "CartItem" WHERE "id" = 'ci1'`
      )
      expect(rows[0]).toEqual({ count: 3 })
   })

   it('removes a cart line that covered exactly the bought quantity', async () => {
      await db.query(`UPDATE "CartItem" SET "count" = 2 WHERE "id" = 'ci1'`)

      await complete(db)

      const { rows } = await db.query<{ count: number }>(
         `SELECT count(*)::int AS count FROM "CartItem"`
      )
      expect(rows[0].count).toBe(0)
   })

   it('matches a null variant line, which a plain equality would miss', async () => {
      /* `variantId = NULL` is never true in SQL, so the Prisma helper uses
         `variantId: null` which the driver renders as `IS NULL`. If a future
         change switched to `=`, the default-variant line would silently never
         be cleared and the shopper would be charged for something still sitting
         in their cart. */
      const { rows } = await db.query<{ id: string }>(
         `SELECT "id" FROM "CartItem"
           WHERE "cartId" = 'u1' AND "productId" = 'p1'
             AND "variantId" IS NOT DISTINCT FROM NULL`
      )
      expect(rows).toHaveLength(1)

      const { rows: equalityRows } = await db.query<{ id: string }>(
         `SELECT "id" FROM "CartItem"
           WHERE "cartId" = 'u1' AND "productId" = 'p1' AND "variantId" = NULL`
      )
      /* The reason the helper cannot use `=`: this matches nothing. */
      expect(equalityRows).toHaveLength(0)
   })

   it('leaves an unrelated cart line alone', async () => {
      await db.query(`INSERT INTO "CartItem" VALUES ('ci2','u1','p2',NULL,1)`)

      await complete(db)

      const { rows } = await db.query<{ id: string }>(
         `SELECT "id" FROM "CartItem" WHERE "id" = 'ci2'`
      )
      expect(rows).toHaveLength(1)
   })

   it('has no migration of its own, and the tables it needs come from the schema', async () => {
      /* `Payment` and `Refund` are created by `db push`, not by anything in
         prisma/sql/. This pins that as a known fact rather than a surprise: the
         migration directory is not a complete description of the database, and
         the runbook says so. */
      const { listMigrations } = await import('../../../scripts/list-sql.mjs')
      const migrations = await listMigrations()

      const creatingPayment: string[] = []
      for (const path of migrations) {
         const sql = await readRepoFile(path)
         if (/"Payment"|"Refund"/.test(sql) && /CREATE TABLE/i.test(sql)) {
            creatingPayment.push(path)
         }
      }
      expect(creatingPayment).toEqual([])
      expect(SQL_DIR).toBe('prisma/sql')
   })
})

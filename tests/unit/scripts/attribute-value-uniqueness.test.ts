import { readFile } from 'node:fs/promises'

import { PGlite } from '@electric-sql/pglite'

import { SQL_DIR } from '../../../scripts/list-sql.mjs'
import { splitStatements } from '../../../scripts/split-sql.mjs'

/**
 * Executes `prisma/sql/2026-12-05-attribute-value-uniqueness.sql` against real
 * PostgreSQL.
 *
 * The rule has a subtlety that is easy to get wrong in either direction, and
 * neither direction is visible in the TypeScript: a key that is too strict
 * (`(productId, definitionId)`) breaks MULTI_SELECT, and a plain
 * `UNIQUE (productId, definitionId, optionId)` does nothing for scalar
 * attributes because PostgreSQL treats each NULL as distinct. Only an actual
 * run shows which one was chosen, so this suite seeds both duplicate shapes
 * and asserts that the repair keeps the legitimate multi-select rows.
 */
// eslint-disable-next-line security/detect-non-literal-fs-filename -- repo-relative path built from `SQL_DIR`
const readRepoFile = (path: string) => readFile(path, 'utf8')

const MIGRATION = `${SQL_DIR}/2026-12-05-attribute-value-uniqueness.sql`

/** The subset of the production table the migration touches. */
const BASE_TABLE = `
CREATE TABLE "ProductAttributeValue" (
  "id" TEXT PRIMARY KEY,
  "productId" TEXT NOT NULL,
  "definitionId" TEXT NOT NULL,
  "optionId" TEXT,
  "valueText" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`

const apply = async (db: PGlite) => {
   const sql = await readRepoFile(MIGRATION)
   const statements = splitStatements(sql)
   for (const statement of statements) await db.query(statement)
   return statements.length
}

const seed = async (db: PGlite) => {
   /* Every shape that exists in a real database:
      - a MULTI_SELECT attribute with two legitimate options (must survive);
      - one of those options repeated (must be collapsed to one);
      - a scalar attribute stored twice through `optionId = NULL` (must be
        collapsed — this is the case a plain UNIQUE would miss);
      - the same option on a different product (must survive);
      - the same option under a different attribute (must survive). */
   await db.exec(`
      INSERT INTO "ProductAttributeValue" ("id","productId","definitionId","optionId","valueText") VALUES
        ('a1','p1','color','red',NULL),
        ('a2','p1','color','red',NULL),
        ('a3','p1','color','blue',NULL),
        ('b1','p1','material',NULL,'چرم'),
        ('b2','p1','material',NULL,'چرم'),
        ('c1','p2','color','red',NULL),
        ('d1','p1','storage','128',NULL);
   `)
}

const survivors = async (db: PGlite) => {
   const { rows } = await db.query<{ id: string }>(
      'SELECT "id" FROM "ProductAttributeValue" ORDER BY "id"'
   )
   return rows.map((row) => row.id)
}

describe('attribute value uniqueness migration', () => {
   let db: PGlite

   beforeEach(async () => {
      db = new PGlite()
      await db.exec(BASE_TABLE)
      await seed(db)
   })

   afterEach(async () => {
      await db.close()
   })

   it('repairs duplicates and keeps every legitimate row', async () => {
      await apply(db)

      /* `a2` and `b2` are the duplicates; the surviving `a3` is what proves the
         key did not collapse MULTI_SELECT into single-select, and `c1`/`d1`
         prove it is scoped to the product and the attribute. */
      await expect(survivors(db)).resolves.toEqual([
         'a1',
         'a3',
         'b1',
         'c1',
         'd1',
      ])
   })

   it('keeps the oldest row of each duplicate group', async () => {
      await apply(db)

      /* `id` ordering is the tie-breaker, so the repair is deterministic and a
         re-run cannot pick a different survivor. */
      const { rows } = await db.query<{ id: string }>(
         `SELECT "id" FROM "ProductAttributeValue"
          WHERE "productId" = 'p1' AND "definitionId" = 'color'
          ORDER BY "id"`
      )
      expect(rows.map((row) => row.id)).toEqual(['a1', 'a3'])
   })

   it('still allows several options of one MULTI_SELECT attribute', async () => {
      await apply(db)

      /* The regression a plain `(productId, definitionId)` key would cause. */
      await expect(
         db.exec(`INSERT INTO "ProductAttributeValue" ("id","productId","definitionId","optionId")
                 VALUES ('e1','p1','color','green')`)
      ).resolves.toBeDefined()
   })

   it('rejects the same option twice for one product', async () => {
      await apply(db)

      await expect(
         db.exec(`INSERT INTO "ProductAttributeValue" ("id","productId","definitionId","optionId")
                 VALUES ('e2','p1','color','red')`)
      ).rejects.toThrow(/duplicate key value violates unique constraint/)
   })

   it('rejects a second scalar value, which a plain UNIQUE would allow', async () => {
      await apply(db)

      /* Both rows carry `optionId = NULL`; only `NULLS NOT DISTINCT` makes
         them collide. Without it a product would silently accumulate values
         and the last one would win on read. */
      await expect(
         db.exec(`INSERT INTO "ProductAttributeValue" ("id","productId","definitionId","valueText")
                 VALUES ('e3','p1','material','پارچه')`)
      ).rejects.toThrow(/duplicate key value violates unique constraint/)
   })

   it('still allows the same option on another product and under another attribute', async () => {
      await apply(db)

      await expect(
         db.exec(`INSERT INTO "ProductAttributeValue" ("id","productId","definitionId","optionId")
                 VALUES ('e4','p3','color','red')`)
      ).resolves.toBeDefined()
      await expect(
         db.exec(`INSERT INTO "ProductAttributeValue" ("id","productId","definitionId","optionId")
                 VALUES ('e5','p1','finish','red')`)
      ).resolves.toBeDefined()
   })

   it('is idempotent: a second deploy changes nothing', async () => {
      await apply(db)
      const before = await survivors(db)

      await expect(apply(db)).resolves.toBeGreaterThan(0)

      await expect(survivors(db)).resolves.toEqual(before)
   })

   it('is picked up by the deploy script, which reads the directory', async () => {
      /* A migration that is written but never listed would silently never run;
         the naming convention is what puts it in the deploy. */
      const { listMigrations } = await import('../../../scripts/list-sql.mjs')

      await expect(listMigrations()).resolves.toContain(
         'prisma/sql/2026-12-05-attribute-value-uniqueness.sql'
      )
   })
})

import { readFileSync } from 'node:fs'
import pg from 'pg'
import { splitStatements } from './scripts/split-sql.mjs'
const c = new pg.Client({ connectionString: 'postgresql://shop:shop@127.0.0.1:5432/avalunashop?schema=public' })
await c.connect()
const sql = readFileSync('prisma/sql/2026-12-09-attribute-groups.sql','utf8')
for (const st of splitStatements(sql)) await c.query(st)
const g = await c.query('select name, "sortOrder" from "AttributeGroup"')
console.log('groups:', JSON.stringify(g.rows))
// idempotent re-run
for (const st of splitStatements(sql)) await c.query(st)
const g2 = await c.query('select count(*)::int as n from "AttributeGroup"')
console.log('after second run:', g2.rows[0].n, 'group(s)')
await c.end()

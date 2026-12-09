import { readFileSync } from 'node:fs'
import pg from 'pg'
const c = new pg.Client({ connectionString: 'postgresql://shop:shop@127.0.0.1:5432/avalunashop?schema=public' })
await c.connect()
await c.query(readFileSync('/tmp/schema.sql','utf8'))
const r = await c.query("select count(*)::int as n from information_schema.tables where table_schema='public'")
const g = await c.query("select to_regclass('\"AttributeGroup\"') as t")
console.log('tables:', r.rows[0].n, '| AttributeGroup:', g.rows[0].t)
await c.end()

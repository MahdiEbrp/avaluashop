#!/usr/bin/env node
/**
 * A drop-in replacement for the `schema-engine` binary Prisma normally
 * downloads from binaries.prisma.sh.
 *
 * Why this exists: that host is unreachable from this sandbox, so
 * `prisma db push` — and therefore any dev server or e2e run — fails at the
 * first step. The engine it wants is also published as a WebAssembly module
 * (`@prisma/schema-engine-wasm`), same version, same Rust code. This wrapper
 * speaks Prisma's JSON-RPC protocol on stdin/stdout and forwards each request
 * to the wasm engine.
 *
 * It is a test-environment shim, not part of the application. Nothing in
 * `src/` imports it and it is not referenced by the build.
 *
 * Usage:
 *   PRISMA_SCHEMA_ENGINE_BINARY=$PWD/scripts/dev/schema-engine-wasm.mjs \
 *     npx prisma db push --skip-generate
 */

import { SchemaEngine } from '@prisma/schema-engine-wasm'
import { createInterface } from 'node:readline'

/**
 * The engine talks to the database through a driver adapter; the wasm build
 * takes one as a plain object. `pg` is already a dependency of the project
 * (Prisma's own `@prisma/adapter-pg` uses it).
 */
function makeAdapter(connectionString) {
   return {
      async queryRaw(params) {
         const { Client } = await import('pg')
         const client = new Client({ connectionString })
         await client.connect()
         try {
            const result = await client.query(params.sql, params.args ?? [])
            return { columns: result.fields.map((f) => f.name), rows: result.rows }
         } finally {
            await client.end()
         }
      },
      async executeRaw(params) {
         const { Client } = await import('pg')
         const client = new Client({ connectionString })
         await client.connect()
         try {
            const result = await client.query(params.sql, params.args ?? [])
            return result.rowCount
         } finally {
            await client.end()
         }
      },
   }
}

function reply(id, result) {
   process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`)
}

function replyError(id, message) {
   process.stdout.write(
      `${JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32_000, message } })}\n`
   )
}

const connectionString =
   process.env.DATABASE_URL ?? 'postgresql://postgres@127.0.0.1:5432/postgres'

const engine = await SchemaEngine.new(
   { datamodels: undefined },
   () => {},
   makeAdapter(connectionString)
)

const lines = createInterface({ input: process.stdin })

lines.on('line', async (line) => {
   const trimmed = line.trim()
   if (!trimmed) return

   let request
   try {
      request = JSON.parse(trimmed)
   } catch {
      return
   }

   const { id, method, params } = request

   try {
      /* `datamodels` arrives with every schema-loading call, so the engine
         always sees the schema the CLI is actually working from. */
      if (params?.to?.files || params?.from?.files) {
         const files = [
            ...(params.to?.files ?? []),
            ...(params.from?.files ?? []),
         ].map((file) => [file.path, file.content])
         if (files.length > 0) {
            engine.setDatamodels?.(files)
         }
      }

      const result = await engine[method](params)
      reply(id, result)
   } catch (error) {
      process.stderr.write('SHIM ERR [' + method + ']: ' + String(error?.stack ?? error) + '\n'); replyError(id, String(error?.message ?? error))
   }
})

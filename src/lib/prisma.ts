import { PrismaPg } from '@prisma/adapter-pg'

import { PrismaClient } from '../generated/prisma/client'
import { normalizeDatabaseUrl } from './database-url'

/* Sensitive authentication hashes and encrypted gateway credentials are omitted
   globally by default so accidental `include` queries never serialize them.
   Internal modules that genuinely verify an OTP or decrypt a gateway secret
   must opt in explicitly with `select`. */
export const GLOBAL_SENSITIVE_OMIT = {
   user: { otpHash: true },
   /* The administrator password hash is never part of a default read; the
     sign-in route selects it explicitly. */
   owner: { otpHash: true, passwordHash: true },
   author: { otpHash: true },
   paymentProvider: { credentialsEncrypted: true },
   shippingCarrier: { credentialsEncrypted: true },
} as const

/*
 * Pool sizing is per process, and a serverless platform starts many processes:
 * 25 connections × N instances exhausts a small Postgres long before the shop
 * is busy. The default therefore stays modest and an operator who runs a bigger
 * instance (or a dedicated pooler) can raise it.
 *
 * On Vercel there is no shared pool unless a pooler sits in front of Postgres
 * (`?pgbouncer=true` / Neon's pooled endpoint). Set `DATABASE_POOL_MAX` and keep
 * `DATABASE_URL` pointed at the pooler; `docs/release-runbook.md` covers it.
 */
const DEFAULT_POOL_MAX = 10

function poolMax(): number {
   const raw = Number.parseInt(process.env.DATABASE_POOL_MAX ?? '', 10)

   return Number.isInteger(raw) && raw >= 1 && raw <= 100
      ? raw
      : DEFAULT_POOL_MAX
}

// Prisma 7 requires a driver adapter instead of a `url` in the schema.
const createPrismaClient = () =>
   new PrismaClient({
      adapter: new PrismaPg({
         connectionString: normalizeDatabaseUrl(process.env.DATABASE_URL),
         max: poolMax(),
         idleTimeoutMillis: 30_000,
      }),
      omit: GLOBAL_SENSITIVE_OMIT,
   })

// Attached to `global` in development to avoid exhausting the connection pool
// on hot reloads. https://pris.ly/d/help/next-js-best-practices
const globalForPrisma = globalThis as unknown as {
   prisma?: ReturnType<typeof createPrismaClient>
}

const prisma = globalForPrisma.prisma ?? createPrismaClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma

export default prisma

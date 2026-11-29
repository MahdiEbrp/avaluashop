import { PrismaPg } from '@prisma/adapter-pg'

import { PrismaClient } from '../generated/prisma/client'

/* Sensitive authentication hashes and encrypted gateway credentials are omitted
   globally by default so accidental `include` queries never serialize them.
   Internal modules that genuinely verify an OTP or decrypt a gateway secret
   must opt in explicitly with `select`. */
export const GLOBAL_SENSITIVE_OMIT = {
   user: { otpHash: true },
   owner: { otpHash: true },
   author: { otpHash: true },
   paymentProvider: { credentialsEncrypted: true },
   shippingCarrier: { credentialsEncrypted: true },
} as const

// Prisma 7 requires a driver adapter instead of a `url` in the schema.
const createPrismaClient = () =>
   new PrismaClient({
      adapter: new PrismaPg({
         connectionString: process.env.DATABASE_URL,
         // The default pool is 10; under the load test the queue, not the
         // database, was the bottleneck at 100 concurrent clients.
         max: 25,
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

import { avaluaTableFeatures } from '@/lib/table-features'
import { PrismaPg } from '@prisma/adapter-pg'


/** The global and client shapes this file pokes at, typed without `any`. */
const globalState = globalThis as typeof globalThis & { prisma?: unknown }
interface Probe {
   options?: {
      adapter?: {
         config?: { connectionString?: string }
         connectionString?: string
      }
   }
}

describe('avaluaTableFeatures', () => {
   it('registers the row models the tables rely on', () => {
      expect(avaluaTableFeatures).toHaveProperty('filteredRowModel')
      expect(avaluaTableFeatures).toHaveProperty('paginatedRowModel')
   })
})

describe('lib/prisma', () => {
   afterEach(() => {
      vi.resetModules()
      delete globalState.prisma
   })

   it('creates one client with the pg adapter and reuses it', async () => {
      const { default: prisma } = await import('@/lib/prisma')
      const { default: again } = await import('@/lib/prisma')

      expect(prisma).toBe(again)
      expect(globalState.prisma).toBe(prisma)
      expect((prisma as unknown as Probe).options).toBeDefined()
   })

   it('omits every stored authentication secret by default', async () => {
      /* A forgotten `select` must never serialise an OTP hash or an
         administrator password hash; the sign-in routes opt in explicitly. */
      const { GLOBAL_SENSITIVE_OMIT } = await import('@/lib/prisma')

      expect(GLOBAL_SENSITIVE_OMIT.owner).toMatchObject({
         otpHash: true,
         passwordHash: true,
      })
      expect(GLOBAL_SENSITIVE_OMIT.user).toMatchObject({ otpHash: true })
      expect(GLOBAL_SENSITIVE_OMIT.author).toMatchObject({ otpHash: true })
   })

   it('wires the adapter with the pooled connection string', async () => {
      const { default: prisma } = await import('@/lib/prisma')
      const adapter = (prisma as unknown as Probe).options?.adapter

      expect(adapter).toBeInstanceOf(PrismaPg)
      expect(
         adapter?.config?.connectionString ?? adapter?.connectionString
      ).toBe(process.env.DATABASE_URL)
   })

   it('sizes the pool from DATABASE_POOL_MAX and ignores nonsense', async () => {
      /* A serverless platform starts many processes; the default is deliberately
         small and only an operator who knows their pooler may raise it. */
      const poolOf = async (raw?: string) => {
         if (raw) process.env.DATABASE_POOL_MAX = raw
         else delete process.env.DATABASE_POOL_MAX
         vi.resetModules()
         delete globalState.prisma
         const { default: prisma } = await import('@/lib/prisma')
         const adapter = (prisma as unknown as Probe).options?.adapter as {
            config?: { max?: number }
         }
         return adapter.config?.max
      }

      await expect(poolOf()).resolves.toBe(10)
      await expect(poolOf('40')).resolves.toBe(40)
      /* Out of range, zero, and garbage all fall back to the default. */
      await expect(poolOf('0')).resolves.toBe(10)
      await expect(poolOf('500')).resolves.toBe(10)
      await expect(poolOf('many')).resolves.toBe(10)

      delete process.env.DATABASE_POOL_MAX
   })
})

/**
 * Shared, typed doubles for everything a unit test must not touch for real:
 * the database, the network, cookies, navigation and the Next router cache.
 *
 * The Prisma double is intentionally hand-written instead of `vi.mock`-heavy:
 * tree-shaken modules run in isolated module graphs, so a stub passed through a
 * global registry is the only reliable way to reach them.
 */
import type { Mock } from 'vitest'

export type MockFn = Mock

/* ------------------------------------------------------------------ *
 * database
 * ------------------------------------------------------------------ */

type TableMock = Record<string, MockFn>

export interface PrismaMock {
   user: TableMock
   cart: TableMock
   cartItem: TableMock
   product: TableMock
   attributeDefinition: TableMock
   attributeGroup: TableMock
   attributeOption: TableMock
   categoryAttribute: TableMock
   productAttributeValue: TableMock
   productOption: TableMock
   productOptionValue: TableMock
   productVariant: TableMock
   variantOptionValue: TableMock
   order: TableMock
   orderItem: TableMock
   payment: TableMock
   address: TableMock
   banner: TableMock
   brand: TableMock
   category: TableMock
   blog: TableMock
   discountCode: TableMock
   refund: TableMock
   notification: TableMock
   productReview: TableMock
   error: TableMock
   file: TableMock
   owner: TableMock
   role: TableMock
   userRole: TableMock
   author: TableMock
   provider: TableMock
   paymentProvider: TableMock
   storeSetting: TableMock
   shippingMethod: TableMock
   shippingCarrier: TableMock
   taxRate: TableMock
   installationState: TableMock
   mailSetting: TableMock
   smsSetting: TableMock
   capturedMessage: TableMock
   auditLog: TableMock
   $queryRaw: MockFn
   $executeRaw: MockFn
   $transaction: MockFn
   $connect: MockFn
   $disconnect: MockFn
}

const TABLES = [
   'user',
   'cart',
   'cartItem',
   'product',
   'attributeDefinition',
   'attributeGroup',
   'attributeOption',
   'categoryAttribute',
   'productAttributeValue',
   'productOption',
   'productOptionValue',
   'productVariant',
   'variantOptionValue',
   'order',
   'orderItem',
   'payment',
   'address',
   'banner',
   'brand',
   'category',
   'blog',
   'discountCode',
   'refund',
   'notification',
   'productReview',
   'error',
   'file',
   'owner',
   'role',
   'userRole',
   'author',
   'provider',
   'paymentProvider',
   'storeSetting',
   'shippingMethod',
   'shippingCarrier',
   'taxRate',
   'installationState',
   'mailSetting',
   'smsSetting',
   'capturedMessage',
   'auditLog',
   'appSecret',
]

const CRUD = [
   'findMany',
   'findUnique',
   'findUniqueOrThrow',
   'findFirst',
   'findFirstOrThrow',
   'create',
   'createMany',
   'update',
   'updateMany',
   'upsert',
   'delete',
   'deleteMany',
   'count',
   'aggregate',
   'groupBy',
]

export function createPrismaMock(): PrismaMock {
   const mock = {
      $queryRaw: vi.fn(() => Promise.resolve([{ '?column?': 1 }])),
      $executeRaw: vi.fn(() => Promise.resolve(0)),
      $connect: vi.fn(() => {
         return Promise.resolve()
      }),
      $disconnect: vi.fn(() => {
         return Promise.resolve()
      }),
   } as PrismaMock

   mock.$transaction = vi.fn(async (arg: unknown) => {
      if (typeof arg === 'function')
         return await (arg as (tx: unknown) => unknown)(mock)

      if (Array.isArray(arg)) return await Promise.all(arg)
   })

   for (const table of TABLES) {
      const delegate: TableMock = {}

      for (const method of CRUD) {
         delegate[method] = vi.fn(() => {
            if (method === 'findMany' || method === 'groupBy')
               return Promise.resolve([])
            if (method.startsWith('find')) return Promise.resolve(null)
            if (method === 'count') return Promise.resolve(0)
            return Promise.resolve(null)
         })
      }

      mock[table as keyof PrismaMock] = delegate as never
   }

   return mock
}

/* The registry survives isolated module graphs within one worker. */
const registry = globalThis as unknown as { __prismaMock?: PrismaMock }

export const prismaMock: PrismaMock =
   registry.__prismaMock ?? (registry.__prismaMock = createPrismaMock())

/** Re-arm every delegate between tests without losing the registry identity. */
export function resetPrismaMock() {
   for (const table of TABLES) {
      const delegate = prismaMock[table as keyof PrismaMock] as TableMock

      for (const method of CRUD) delegate[method].mockReset()

      for (const method of CRUD) {
         delegate[method].mockImplementation(() => {
            if (method === 'findMany' || method === 'groupBy')
               return Promise.resolve([])
            if (method.startsWith('find')) return Promise.resolve(null)
            if (method === 'count') return Promise.resolve(0)
            return Promise.resolve(null)
         })
      }
   }

   /* Every admin request now costs a database read: `requirePermission` asks
      which roles the caller holds, where `adminId` used to trust a header.
      Without a default every one of the ~500 admin route tests would answer 403
      for the wrong reason — the fixture, not the behaviour. This is the
      owner-holding `ADMIN` header in tests/unit/api/helpers.ts, so a route
      test that sets that header gets the same "allowed" it got before.

      A test that wants the door closed overrides it for one call:
      `prismaMock.user.findUnique.mockResolvedValueOnce(null)`. */
   prismaMock.user.findUnique.mockReset()
   /* Implementation, not `mockResolvedValue`: the gate and the route body both
      call `user.findUnique`, and a blanket value made "GET a missing user" test
      return 403 from the gate instead of 404 from the body. The gate is the
      only caller that selects `roles`, so it is the only one answered here. */
   prismaMock.user.findUnique.mockImplementation((args: unknown) => {
      const select = (args as { select?: Record<string, unknown> } | undefined)
         ?.select
      if (select && 'roles' in select) {
         return Promise.resolve({
            id: 'owner-1',
            isActive: true,
            roles: [{ roleId: 'owner' }],
         })
      }
      return Promise.resolve(null)
   })

   prismaMock.$queryRaw.mockReset()
   prismaMock.$queryRaw.mockResolvedValue([{ '?column?': 1 }])
   prismaMock.$executeRaw.mockReset()
   prismaMock.$executeRaw.mockResolvedValue(0)
   prismaMock.$transaction.mockReset()
   prismaMock.$transaction.mockImplementation(async (arg: unknown) => {
      if (typeof arg === 'function')
         return await (arg as (tx: unknown) => unknown)(prismaMock)
      if (Array.isArray(arg)) return await Promise.all(arg)
   })
}

/** Async factory used by `vi.mock('@/lib/prisma')` in every test file. */
export function prismaModule() {
   return Promise.resolve({ default: prismaMock })
}

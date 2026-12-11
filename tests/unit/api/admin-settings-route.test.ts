import { GET, PUT } from '@/app/api/admin/settings/route'

import { ADMIN, get, json, prismaMock, silenceConsole } from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

const store = {
   id: 'default',
   taxEnabled: true,
   taxRate: 0.09,
   taxLabel: 'مالیات بر ارزش افزوده',
   currency: 'IRT',
   updatedAt: new Date('2026-01-01T00:00:00.000Z'),
}

const bodyOf = async (response: Response) =>
   (await response.json()) as Record<string, unknown>

beforeEach(() => {
   silenceConsole()
   prismaMock.storeSetting.upsert.mockResolvedValue(store)
   prismaMock.taxRate.count.mockResolvedValue(2)
   prismaMock.paymentProvider.count.mockResolvedValue(1)
})

describe('GET /api/admin/settings', () => {
   it('rejects a request without the verified user header', async () => {
      const response = await GET(get())

      expect(response.status).toBe(403)
      await expect(response.json()).resolves.toEqual({ status: 'fail', message: 'FORBIDDEN', errors: null })
   })

   it('reports the currency and the two summary counts', async () => {
      const response = await GET(get(ADMIN))

      expect(response.status).toBe(200)
      await expect(bodyOf(response)).resolves.toEqual({
         currency: 'IRT',
         activeTaxRates: 2,
         activeGateways: 1,
         gatewayCount: 1,
      })
   })

   it('creates the singleton row when it is missing', async () => {
      await GET(get(ADMIN))

      expect(prismaMock.storeSetting.upsert).toHaveBeenCalledWith({
         where: { id: 'default' },
         create: { id: 'default' },
         update: {},
      })
   })

   it('answers a read failure with its stable code', async () => {
      prismaMock.storeSetting.upsert.mockRejectedValue(new Error('db down'))

      const response = await GET(get(ADMIN))

      expect(response.status).toBe(500)
      await expect(response.json()).resolves.toEqual({
         message: 'SETTINGS_READ_FAILED',
      })
   })
})

describe('PUT /api/admin/settings', () => {
   it('rejects a request without the verified user header', async () => {
      const response = await PUT(json({ currency: 'IRT' }))

      expect(response.status).toBe(403)
   })

   it('writes the currency and nothing else', async () => {
      const response = await PUT(json({ currency: 'IRT' }, ADMIN))

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({ saved: true })
      /* Tax and the gateway are written by their own routes now; sending
         them here would recreate the second editor the split removed. */
      expect(prismaMock.storeSetting.upsert).toHaveBeenCalledWith({
         where: { id: 'default' },
         create: { id: 'default', currency: 'IRT' },
         update: { currency: 'IRT' },
      })
   })

   it('rejects a currency the shop does not support', async () => {
      const response = await PUT(json({ currency: 'USD' }, ADMIN))

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toMatchObject({
         message: 'INVALID_SETTINGS',
      })
   })

   it('ignores tax and gateway fields smuggled into the body', async () => {
      const response = await PUT(
         json({ currency: 'IRT', taxRate: 0.5, gatewayActive: true }, ADMIN)
      )

      expect(response.status).toBe(200)
      const call = prismaMock.storeSetting.upsert.mock.calls[0]?.[0] as {
         update: Record<string, unknown>
      }
      expect(call.update).toEqual({ currency: 'IRT' })
   })

   it('rejects malformed JSON as a client error', async () => {
      const broken = new Request('http://localhost/api/test', {
         method: 'PUT',
         headers: { 'content-type': 'application/json', ...ADMIN },
         body: '{',
      })

      const response = await PUT(broken)

      expect(response.status).toBe(400)
   })

   it('answers a write failure with its stable code', async () => {
      prismaMock.storeSetting.upsert.mockRejectedValue(new Error('db down'))

      const response = await PUT(json({ currency: 'IRT' }, ADMIN))

      expect(response.status).toBe(500)
      await expect(response.json()).resolves.toEqual({
         message: 'SETTINGS_SAVE_FAILED',
      })
   })
})

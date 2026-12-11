import {
   DELETE,
   PATCH,
} from '@/app/api/admin/tax-rates/[taxRateId]/route'
import { GET, POST } from '@/app/api/admin/tax-rates/route'

import { ADMIN, call, get, json, prismaMock, silenceConsole } from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

const rate = {
   id: 'tr1',
   title: 'مالیات بر ارزش افزوده',
   rate: 0.09,
   appliesToShipping: true,
   isActive: true,
   priority: 0,
}

const validBody = {
   title: 'مالیات بر ارزش افزوده',
   rate: 0.09,
}

beforeEach(() => {
   silenceConsole()
   prismaMock.taxRate.findMany.mockResolvedValue([rate])
   prismaMock.taxRate.findUnique.mockResolvedValue(rate)
   prismaMock.taxRate.create.mockResolvedValue(rate)
   prismaMock.taxRate.update.mockResolvedValue(rate)
})

describe('GET /api/admin/tax-rates', () => {
   it('rejects a caller without the verified user header', async () => {
      const response = await GET(get())

      expect(response.status).toBe(403)
      await expect(response.json()).resolves.toEqual({ status: 'fail', message: 'FORBIDDEN', errors: null })
   })

   it('lists rates by priority', async () => {
      const response = await GET(get(ADMIN))

      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(prismaMock.taxRate.findMany).toHaveBeenCalledWith({
         orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
      })
   })

   it('answers a read failure with its stable code', async () => {
      prismaMock.taxRate.findMany.mockRejectedValue(new Error('db down'))

      const response = await GET(get(ADMIN))

      expect(response.status).toBe(500)
      await expect(response.json()).resolves.toEqual({
         message: 'TAX_RATES_READ_FAILED',
      })
   })
})

describe('POST /api/admin/tax-rates', () => {
   it('rejects an unauthenticated caller', async () => {
      const response = await POST(json(validBody))

      expect(response.status).toBe(403)
   })

   it('creates a rate with the schema defaults', async () => {
      const response = await POST(json(validBody, ADMIN))

      expect(response.status).toBe(201)
      expect(prismaMock.taxRate.create).toHaveBeenCalledWith({
         data: {
            title: 'مالیات بر ارزش افزوده',
            rate: 0.09,
            appliesToShipping: true,
            isActive: true,
            priority: 0,
         },
      })
   })

   it('rejects a rate above 100%', async () => {
      const response = await POST(json({ ...validBody, rate: 1.5 }, ADMIN))

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
         message: 'INVALID_TAX_RATE',
      })
   })

   it('rejects a negative rate', async () => {
      const response = await POST(json({ ...validBody, rate: -0.1 }, ADMIN))

      expect(response.status).toBe(400)
   })

   it('rejects a title shorter than two characters', async () => {
      const response = await POST(json({ ...validBody, title: 'م' }, ADMIN))

      expect(response.status).toBe(400)
   })

   it('rejects malformed JSON', async () => {
      const broken = new Request('http://localhost/api/test', {
         method: 'POST',
         headers: { 'content-type': 'application/json', ...ADMIN },
         body: '{',
      })

      const response = await POST(broken)

      expect(response.status).toBe(400)
   })

   it('answers a write failure with its stable code', async () => {
      prismaMock.taxRate.create.mockRejectedValue(new Error('db down'))

      const response = await POST(json(validBody, ADMIN))

      expect(response.status).toBe(500)
      await expect(response.json()).resolves.toEqual({
         message: 'TAX_RATE_SAVE_FAILED',
      })
   })
})

describe('PATCH /api/admin/tax-rates/[taxRateId]', () => {
   it('rejects an unauthenticated caller', async () => {
      const response = await PATCH(json({ isActive: false }), call({ taxRateId: 'tr1' }))

      expect(response.status).toBe(403)
   })

   it('updates only the given field', async () => {
      const response = await PATCH(
         json({ priority: 3 }, ADMIN),
         call({ taxRateId: 'tr1' })
      )

      expect(response.status).toBe(200)
      expect(prismaMock.taxRate.update).toHaveBeenCalledWith({
         where: { id: 'tr1' },
         data: { priority: 3 },
      })
   })

   it('rejects an empty patch', async () => {
      const response = await PATCH(json({}, ADMIN), call({ taxRateId: 'tr1' }))

      expect(response.status).toBe(400)
   })

   it('answers a missing rate with 404', async () => {
      prismaMock.taxRate.findUnique.mockResolvedValue(null)

      const response = await PATCH(
         json({ priority: 1 }, ADMIN),
         call({ taxRateId: 'missing' })
      )

      expect(response.status).toBe(404)
      await expect(response.json()).resolves.toEqual({
         message: 'TAX_RATE_NOT_FOUND',
      })
   })

   it('rejects a malformed body', async () => {
      const broken = new Request('http://localhost/api/test', {
         method: 'POST',
         headers: { 'content-type': 'application/json', ...ADMIN },
         body: '{',
      })

      const response = await PATCH(broken, call({ taxRateId: 'tr1' }))

      expect(response.status).toBe(400)
   })

   it('answers a write failure with its stable code', async () => {
      prismaMock.taxRate.update.mockRejectedValue(new Error('db down'))

      const response = await PATCH(
         json({ priority: 2 }, ADMIN),
         call({ taxRateId: 'tr1' })
      )

      expect(response.status).toBe(500)
      await expect(response.json()).resolves.toEqual({
         message: 'TAX_RATE_SAVE_FAILED',
      })
   })
})

describe('DELETE /api/admin/tax-rates/[taxRateId]', () => {
   it('rejects an unauthenticated caller', async () => {
      const response = await DELETE(get(), call({ taxRateId: 'tr1' }))

      expect(response.status).toBe(403)
   })

   it('soft-disables instead of deleting the row', async () => {
      const response = await DELETE(get(ADMIN), call({ taxRateId: 'tr1' }))

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({ deleted: true, rate })
      /* A rate that once applied to an order must stay readable for it. */
      expect(prismaMock.taxRate.update).toHaveBeenCalledWith({
         where: { id: 'tr1' },
         data: { isActive: false },
      })
   })

   it('answers a missing rate with 404', async () => {
      prismaMock.taxRate.findUnique.mockResolvedValue(null)

      const response = await DELETE(get(ADMIN), call({ taxRateId: 'missing' }))

      expect(response.status).toBe(404)
   })

   it('answers a write failure with its stable code', async () => {
      prismaMock.taxRate.update.mockRejectedValue(new Error('db down'))

      const response = await DELETE(get(ADMIN), call({ taxRateId: 'tr1' }))

      expect(response.status).toBe(500)
      await expect(response.json()).resolves.toEqual({
         message: 'TAX_RATE_DELETE_FAILED',
      })
   })
})

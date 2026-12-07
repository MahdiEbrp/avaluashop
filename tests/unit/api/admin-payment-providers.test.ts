import {
   DELETE,
   PATCH,
} from '@/app/api/admin/payment-providers/[providerId]/route'
import { GET, POST } from '@/app/api/admin/payment-providers/route'
import { TABAPAY_SECRET_PURPOSE } from '@/lib/payments/tabapay'
import { encryptSettingSecret } from '@/lib/settings-crypto'

import { ADMIN, call, get, json, prismaMock, silenceConsole } from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

function providerRow(over: Record<string, unknown> = {}) {
   return {
      id: 'gw1',
      code: 'tabapay',
      title: 'TabaPay',
      description: 'درگاه پرداخت',
      websiteUrl: 'https://tabapay.ir',
      isActive: false,
      settings: { sandbox: true },
      credentialsEncrypted: null as string | null,
      credentialsUpdatedAt: null,
      ...over,
   }
}

const validBody = {
   title: 'زرین‌پال',
   sandbox: true,
}

beforeEach(() => {
   process.env.APP_SETTINGS_ENCRYPTION_KEY =
      'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='
   silenceConsole()
   prismaMock.paymentProvider.findMany.mockResolvedValue([providerRow()])
   prismaMock.paymentProvider.findUnique.mockResolvedValue(providerRow())
   prismaMock.paymentProvider.create.mockResolvedValue(providerRow())
   prismaMock.paymentProvider.update.mockResolvedValue(providerRow())
   prismaMock.payment.count.mockResolvedValue(0)
})

afterEach(() => {
   delete process.env.APP_SETTINGS_ENCRYPTION_KEY
})

describe('GET /api/admin/payment-providers', () => {
   it('rejects a caller without the verified user header', async () => {
      const response = await GET(get())

      expect(response.status).toBe(401)
   })

   it('never serialises the encrypted credential blob', async () => {
      prismaMock.paymentProvider.findMany.mockResolvedValue([
         providerRow({
            credentialsEncrypted: encryptSettingSecret(
               'secret',
               TABAPAY_SECRET_PURPOSE
            ),
         }),
      ])

      const response = await GET(get(ADMIN))
      const body = (await response.json()) as Record<string, unknown>[]

      expect(response.status).toBe(200)
      /* The admin UI only needs to know whether a readable key exists. */
      expect(body[0]).not.toHaveProperty('credentialsEncrypted')
      expect(body[0]).toMatchObject({ credentialsConfigured: true })
   })

   it('flags a stored-but-unreadable blob as not configured', async () => {
      prismaMock.paymentProvider.findMany.mockResolvedValue([
         providerRow({ credentialsEncrypted: 'not-a-valid-blob' }),
      ])

      const response = await GET(get(ADMIN))
      const body = (await response.json()) as Record<string, unknown>[]

      expect(body[0]).toMatchObject({ credentialsConfigured: false })
   })

   it('reports the sandbox flag from the settings JSON', async () => {
      prismaMock.paymentProvider.findMany.mockResolvedValue([
         providerRow({ settings: { sandbox: false } }),
      ])

      const response = await GET(get(ADMIN))
      const body = (await response.json()) as Record<string, unknown>[]

      expect(body[0]).toMatchObject({ sandbox: false })
   })

   it('answers a read failure with its stable code', async () => {
      prismaMock.paymentProvider.findMany.mockRejectedValue(new Error('down'))

      const response = await GET(get(ADMIN))

      expect(response.status).toBe(500)
      await expect(response.json()).resolves.toEqual({
         message: 'PAYMENT_PROVIDERS_READ_FAILED',
      })
   })
})

describe('POST /api/admin/payment-providers', () => {
   it('rejects an unauthenticated caller', async () => {
      const response = await POST(json(validBody))

      expect(response.status).toBe(401)
   })

   it('creates an inactive provider without claiming the stable code', async () => {
      const response = await POST(json(validBody, ADMIN))

      expect(response.status).toBe(201)
      const call = prismaMock.paymentProvider.create.mock.calls[0]?.[0] as {
         data: Record<string, unknown>
      }
      /* Only a provider with a registered adapter may carry `code`; a custom
         row with `tabapay` would hijack settings resolution. */
      expect(call.data).toMatchObject({
         title: 'زرین‌پال',
         isActive: false,
         code: null,
         settings: { sandbox: true },
      })
   })

   it('seals a typed merchant key', async () => {
      await POST(json({ ...validBody, merchantKey: 'merchant-secret' }, ADMIN))

      const call = prismaMock.paymentProvider.create.mock.calls[0]?.[0] as {
         data: Record<string, unknown>
      }
      expect(typeof call.data.credentialsEncrypted).toBe('string')
      expect(call.data.credentialsEncrypted).not.toContain('merchant-secret')
      expect(call.data.credentialsUpdatedAt).toBeInstanceOf(Date)
   })

   it('refuses to activate a provider with no key', async () => {
      const response = await POST(json({ ...validBody, isActive: true }, ADMIN))

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
         message: 'GATEWAY_CREDENTIALS_REQUIRED_OR_ENCRYPTION_KEY_INVALID',
      })
      expect(prismaMock.paymentProvider.create).not.toHaveBeenCalled()
   })

   it('refuses to seal a key when the server has no encryption key', async () => {
      delete process.env.APP_SETTINGS_ENCRYPTION_KEY

      const response = await POST(
         json({ ...validBody, merchantKey: 'merchant-secret' }, ADMIN)
      )

      expect(response.status).toBe(400)
      expect(prismaMock.paymentProvider.create).not.toHaveBeenCalled()
   })

   it('activates when a sealable key is supplied', async () => {
      prismaMock.paymentProvider.create.mockResolvedValue(
         providerRow({ isActive: true })
      )

      const response = await POST(
         json({ ...validBody, isActive: true, merchantKey: 'k' }, ADMIN)
      )

      expect(response.status).toBe(201)
   })

   it('rejects a title shorter than two characters', async () => {
      const response = await POST(json({ ...validBody, title: 'ز' }, ADMIN))

      expect(response.status).toBe(400)
   })

   it('rejects a website that is not a URL', async () => {
      const response = await POST(
         json({ ...validBody, websiteUrl: 'not-a-url' }, ADMIN)
      )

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

   it('maps a duplicate title to 409', async () => {
      const duplicate = Object.assign(new Error('unique'), { code: 'P2002' })
      prismaMock.paymentProvider.create.mockRejectedValue(duplicate)

      const response = await POST(json(validBody, ADMIN))

      expect(response.status).toBe(409)
      await expect(response.json()).resolves.toEqual({
         message: 'PAYMENT_PROVIDER_TITLE_EXISTS',
      })
   })

   it('answers any other write failure with its stable code', async () => {
      prismaMock.paymentProvider.create.mockRejectedValue(new Error('down'))

      const response = await POST(json(validBody, ADMIN))

      expect(response.status).toBe(500)
      await expect(response.json()).resolves.toEqual({
         message: 'PAYMENT_PROVIDER_SAVE_FAILED',
      })
   })
})

describe('PATCH /api/admin/payment-providers/[providerId]', () => {
   it('rejects an unauthenticated caller', async () => {
      const response = await PATCH(
         json({ title: 'جدید' }),
         call({ providerId: 'gw1' })
      )

      expect(response.status).toBe(401)
   })

   it('updates a harmless field without the pending guard', async () => {
      const response = await PATCH(
         json({ title: 'عنوان تازه' }, ADMIN),
         call({ providerId: 'gw1' })
      )

      expect(response.status).toBe(200)
      /* A rename cannot break an in-flight checkout, so no count is made. */
      expect(prismaMock.payment.count).not.toHaveBeenCalled()
   })

   it('blocks a key change while a payment is in flight', async () => {
      prismaMock.payment.count.mockResolvedValue(1)

      const response = await PATCH(
         json({ merchantKey: 'new-secret' }, ADMIN),
         call({ providerId: 'gw1' })
      )

      expect(response.status).toBe(409)
      await expect(response.json()).resolves.toEqual({
         message: 'GATEWAY_HAS_PENDING_TRANSACTIONS',
      })
      expect(prismaMock.paymentProvider.update).not.toHaveBeenCalled()
   })

   it('blocks an activation while a payment is in flight', async () => {
      prismaMock.payment.count.mockResolvedValue(1)
      prismaMock.paymentProvider.findUnique.mockResolvedValue(
         providerRow({
            credentialsEncrypted: encryptSettingSecret(
               'k',
               TABAPAY_SECRET_PURPOSE
            ),
         })
      )

      const response = await PATCH(
         json({ isActive: true }, ADMIN),
         call({ providerId: 'gw1' })
      )

      expect(response.status).toBe(409)
   })

   it('allows the change once the window is clear', async () => {
      prismaMock.payment.count.mockResolvedValue(0)

      const response = await PATCH(
         json({ sandbox: false }, ADMIN),
         call({ providerId: 'gw1' })
      )

      expect(response.status).toBe(200)
      expect(prismaMock.payment.count).toHaveBeenCalledWith({
         where: expect.objectContaining({ status: 'Processing' }),
      })
   })

   it('only counts recent payments, so an abandoned row cannot freeze it', async () => {
      await PATCH(json({ sandbox: false }, ADMIN), call({ providerId: 'gw1' }))

      const call_ = prismaMock.payment.count.mock.calls[0]?.[0] as {
         where: { createdAt: { gte: Date } }
      }
      const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000
      expect(call_.where.createdAt.gte.getTime()).toBeGreaterThan(
         twoHoursAgo - 5 * 1000
      )
   })

   it('keeps the stored key when the field is omitted', async () => {
      const stored = encryptSettingSecret('k', TABAPAY_SECRET_PURPOSE)
      prismaMock.paymentProvider.findUnique.mockResolvedValue(
         providerRow({ credentialsEncrypted: stored })
      )

      await PATCH(json({ title: 'نام' }, ADMIN), call({ providerId: 'gw1' }))

      const call_ = prismaMock.paymentProvider.update.mock.calls[0]?.[0] as {
         data: Record<string, unknown>
      }
      expect(call_.data.credentialsEncrypted).toBe(stored)
    })

   it('refuses to activate a provider whose stored key is unreadable', async () => {
      prismaMock.paymentProvider.findUnique.mockResolvedValue(
         providerRow({ credentialsEncrypted: 'corrupt' })
      )

      const response = await PATCH(
         json({ isActive: true }, ADMIN),
         call({ providerId: 'gw1' })
      )

      expect(response.status).toBe(400)
   })

   it('merges the sandbox flag into the existing settings JSON', async () => {
      prismaMock.paymentProvider.findUnique.mockResolvedValue(
         providerRow({ settings: { sandbox: true, terminal: 't1' } })
      )

      await PATCH(json({ sandbox: false }, ADMIN), call({ providerId: 'gw1' }))

      const call_ = prismaMock.paymentProvider.update.mock.calls[0]?.[0] as {
         data: { settings: Record<string, unknown> }
      }
      /* Unknown keys are shared provider configuration; a replace would drop
         them. */
      expect(call_.data.settings).toEqual({ sandbox: false, terminal: 't1' })
   })

   it('rejects a key that cannot be sealed when the server has no key', async () => {
      delete process.env.APP_SETTINGS_ENCRYPTION_KEY

      const response = await PATCH(
         json({ merchantKey: 'new-secret' }, ADMIN),
         call({ providerId: 'gw1' })
      )

      expect(response.status).toBe(400)
      expect(prismaMock.paymentProvider.update).not.toHaveBeenCalled()
    })

   it('writes an explicit deactivation without needing a key', async () => {
      const response = await PATCH(
         json({ isActive: false }, ADMIN),
         call({ providerId: 'gw1' })
      )

      expect(response.status).toBe(200)
      const call_ = prismaMock.paymentProvider.update.mock.calls[0]?.[0] as {
         data: Record<string, unknown>
      }
      expect(call_.data.isActive).toBe(false)
   })

   it('writes a cleared description and website as null', async () => {
      await PATCH(
         json({ description: null, websiteUrl: null }, ADMIN),
         call({ providerId: 'gw1' })
      )

      const call_ = prismaMock.paymentProvider.update.mock.calls[0]?.[0] as {
         data: Record<string, unknown>
      }
      expect(call_.data).toMatchObject({ description: null, websiteUrl: null })
   })

   it('refreshes the timestamp when a new key is sealed', async () => {
      await PATCH(
         json({ merchantKey: 'new-secret' }, ADMIN),
         call({ providerId: 'gw1' })
      )

      const call_ = prismaMock.paymentProvider.update.mock.calls[0]?.[0] as {
         data: Record<string, unknown>
      }
      expect(call_.data.credentialsUpdatedAt).toBeInstanceOf(Date)
   })

   it('answers a missing provider with 404', async () => {
      prismaMock.paymentProvider.findUnique.mockResolvedValue(null)

      const response = await PATCH(
         json({ title: 'نام' }, ADMIN),
         call({ providerId: 'missing' })
      )

      expect(response.status).toBe(404)
   })

   it('rejects an empty patch', async () => {
      const response = await PATCH(json({}, ADMIN), call({ providerId: 'gw1' }))

      expect(response.status).toBe(400)
   })

   it('rejects malformed JSON', async () => {
      const broken = new Request('http://localhost/api/test', {
         method: 'POST',
         headers: { 'content-type': 'application/json', ...ADMIN },
         body: '{',
      })

      const response = await PATCH(broken, call({ providerId: 'gw1' }))

      expect(response.status).toBe(400)
   })

   it('maps a duplicate title to 409', async () => {
      const duplicate = Object.assign(new Error('unique'), { code: 'P2002' })
      prismaMock.paymentProvider.update.mockRejectedValue(duplicate)

      const response = await PATCH(
         json({ title: 'تکراری' }, ADMIN),
         call({ providerId: 'gw1' })
      )

      expect(response.status).toBe(409)
   })

   it('answers any other write failure with its stable code', async () => {
      prismaMock.paymentProvider.update.mockRejectedValue(new Error('down'))

      const response = await PATCH(
         json({ title: 'نام' }, ADMIN),
         call({ providerId: 'gw1' })
      )

      expect(response.status).toBe(500)
      await expect(response.json()).resolves.toEqual({
         message: 'PAYMENT_PROVIDER_SAVE_FAILED',
      })
   })
})

describe('DELETE /api/admin/payment-providers/[providerId]', () => {
   it('rejects an unauthenticated caller', async () => {
      const response = await DELETE(get(), call({ providerId: 'gw1' }))

      expect(response.status).toBe(401)
   })

   it('soft-disables instead of deleting the row', async () => {
      const response = await DELETE(get(ADMIN), call({ providerId: 'gw1' }))

      expect(response.status).toBe(200)
      /* `Payment` rows point here; removing the row would orphan every
         historical charge. */
      expect(prismaMock.paymentProvider.update).toHaveBeenCalledWith(
         expect.objectContaining({
            where: { id: 'gw1' },
            data: { isActive: false },
         })
      )
    })

   it('answers a missing provider with 404', async () => {
      prismaMock.paymentProvider.findUnique.mockResolvedValue(null)

      const response = await DELETE(get(ADMIN), call({ providerId: 'missing' }))

      expect(response.status).toBe(404)
   })

   it('answers a write failure with its stable code', async () => {
      prismaMock.paymentProvider.update.mockRejectedValue(new Error('down'))

      const response = await DELETE(get(ADMIN), call({ providerId: 'gw1' }))

      expect(response.status).toBe(500)
      await expect(response.json()).resolves.toEqual({
         message: 'PAYMENT_PROVIDER_DELETE_FAILED',
      })
   })
})

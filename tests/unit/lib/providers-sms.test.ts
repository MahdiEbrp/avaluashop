/**
 * The two SMS adapters and the stored mode that chooses between them.
 *
 * The live one is tested for the refusals that matter — a missing key, a
 * rejected request — because those are the paths that silently swallow an OTP and
 * leave a customer staring at "code sent". The fake is tested for the property
 * the whole feature exists for: the message is readable afterwards.
 */
import {
   FakeSmsProvider,
   LiveSmsProvider,
   readCapturedSms,
   renderSmsBody,
} from '@/lib/providers/sms'

import { prismaMock, resetPrismaMock } from '../support/db'

vi.mock('@/lib/prisma', () => import('../support/db').then((m) => m.prismaModule()))

beforeEach(() => {
   resetPrismaMock()
   vi.unstubAllGlobals()
   delete process.env.SMS_API_KEY
})

const OTP = {
   Mobile: '09121234567',
   TemplateId: 100_000,
   Parameters: [{ name: 'Code', value: '123456' }],
}

describe('renderSmsBody', () => {
   it('renders a template id and its parameters', () => {
      /* The live adapter never sees the final text — sms.ir renders it server
         side — so the fake renders the parameters itself rather than inventing a
         sentence. An operator needs the exact code, not a plausible message. */
      expect(renderSmsBody(OTP)).toBe('الگو #100000 — Code: 123456')
   })

   it('joins several parameters', () => {
      expect(
         renderSmsBody({
            Mobile: '09121234567',
            TemplateId: 100_002,
            Parameters: [
               { name: 'OrderNumber', value: '1204' },
               { name: 'Amount', value: '۳۸٬۶۶۴٬۸۰۰' },
            ],
         })
      ).toBe('الگو #100002 — OrderNumber: 1204 · Amount: ۳۸٬۶۶۴٬۸۰۰')
   })

   it('omits the separator when there are no parameters', () => {
      expect(
         renderSmsBody({ Mobile: '09121234567', TemplateId: 7, Parameters: [] })
      ).toBe('الگو #7')
   })
})

describe('LiveSmsProvider', () => {
   it('refuses to send with no API key, without making a request', async () => {
      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)

      await expect(new LiveSmsProvider().send(OTP)).rejects.toThrow(
         'SMS_API_KEY_NOT_CONFIGURED'
      )
      expect(fetchMock).not.toHaveBeenCalled()
   })

   it('posts the template to sms.ir with the key in a header', async () => {
      process.env.SMS_API_KEY = 'test-key'
      const fetchMock = vi.fn().mockResolvedValue({
         ok: true,
         json: () => Promise.resolve({ status: 1 }),
      })
      vi.stubGlobal('fetch', fetchMock)

      await new LiveSmsProvider().send(OTP)

      const [url, init] = fetchMock.mock.calls[0]
      expect(url).toBe('https://api.sms.ir/v1/send/verify')
      expect(init.headers['X-API-KEY']).toBe('test-key')
      expect(JSON.parse(init.body)).toEqual({
         TemplateId: 100_000,
         Mobile: '09121234567',
         Parameters: [{ name: 'Code', value: '123456' }],
      })
   })

   it('fails loudly on a rejected request, naming the status', async () => {
      /* A 429 from sms.ir is not "sent". Swallowing it would leave the login form
         reporting success with no code anywhere. */
      process.env.SMS_API_KEY = 'test-key'
      vi.stubGlobal(
         'fetch',
         vi.fn().mockResolvedValue({ ok: false, status: 429 })
      )

      await expect(new LiveSmsProvider().send(OTP)).rejects.toThrow(
         'SMS_DELIVERY_FAILED:429'
      )
   })
})

describe('FakeSmsProvider', () => {
   it('records the message instead of sending it', async () => {
      prismaMock.capturedMessage.create.mockResolvedValue({})

      await new FakeSmsProvider().send(OTP)

      expect(prismaMock.capturedMessage.create).toHaveBeenCalledWith({
         data: {
            channel: 'sms',
            recipient: '09121234567',
            subject: null,
            body: 'الگو #100000 — Code: 123456',
            template: '100000',
         },
      })
   })

   it('reports delivery so the caller proceeds normally', async () => {
      prismaMock.capturedMessage.create.mockResolvedValue({})

      await expect(new FakeSmsProvider().send(OTP)).resolves.toEqual({
         delivered: true,
      })
   })

   it('lets a database failure through', async () => {
      /* The fake must not be more forgiving than the live adapter: if the row
         cannot be written, the code was not delivered and the caller has to know. */
      prismaMock.capturedMessage.create.mockRejectedValue(new Error('DB_DOWN'))

      await expect(new FakeSmsProvider().send(OTP)).rejects.toThrow('DB_DOWN')
   })
})

describe('readCapturedSms', () => {
   it('reads the SMS channel newest first, with a default limit', async () => {
      prismaMock.capturedMessage.findMany.mockResolvedValue([])

      await readCapturedSms()

      expect(prismaMock.capturedMessage.findMany).toHaveBeenCalledWith({
         where: { channel: 'sms' },
         orderBy: { createdAt: 'desc' },
         take: 50,
         select: {
            id: true,
            recipient: true,
            body: true,
            template: true,
            createdAt: true,
         },
      })
   })

   it('accepts a caller limit', async () => {
      prismaMock.capturedMessage.findMany.mockResolvedValue([])

      await readCapturedSms(5)

      expect(prismaMock.capturedMessage.findMany).toHaveBeenCalledWith(
         expect.objectContaining({ take: 5 })
      )
   })

   it('returns what the table holds', async () => {
      const row = {
         id: 'm1',
         recipient: '09121234567',
         body: 'Code: 123456',
         template: '100000',
         createdAt: new Date('2026-01-01T00:00:00Z'),
      }
      prismaMock.capturedMessage.findMany.mockResolvedValue([row])

      await expect(readCapturedSms()).resolves.toEqual([row])
   })
})

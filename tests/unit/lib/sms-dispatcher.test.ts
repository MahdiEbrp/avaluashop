/**
 * The dispatcher: one stored row decides which adapter sends the message.
 *
 * The property that matters is the *fallback direction*. An unreadable
 * `SmsSetting` must resolve to Live, never to Fake: a database that cannot be
 * read is a fault, and answering it by quietly switching to a channel that
 * delivers nothing would turn a visible outage into a silent one — customers
 * would never receive a login code and nobody would see an error.
 */
import { FakeSmsProvider, LiveSmsProvider } from '@/lib/providers/sms'
import { resolveSmsProvider, sendTransactionalSMS } from '@/lib/sms'

import { prismaMock, resetPrismaMock } from '../support/db'

vi.mock('@/lib/prisma', () => import('../support/db').then((m) => m.prismaModule()))

beforeEach(() => {
   resetPrismaMock()
})

describe('resolveSmsProvider', () => {
   it('returns the fake when the stored mode says Fake', async () => {
      prismaMock.smsSetting.findUnique.mockResolvedValue({ mode: 'Fake' })

      await expect(resolveSmsProvider('development')).resolves.toBeInstanceOf(
         FakeSmsProvider
      )
   })

   it('returns the live adapter when the stored mode says Live', async () => {
      prismaMock.smsSetting.findUnique.mockResolvedValue({ mode: 'Live' })

      await expect(resolveSmsProvider('development')).resolves.toBeInstanceOf(
         LiveSmsProvider
      )
   })

   it('defaults to live when no row exists', async () => {
      /* A fresh install has no `SmsSetting` row; the absence of a decision is not
         permission to fake it. */
      prismaMock.smsSetting.findUnique.mockResolvedValue(null)

      await expect(resolveSmsProvider('development')).resolves.toBeInstanceOf(
         LiveSmsProvider
      )
   })

   it('defaults to live when the database cannot be read', async () => {
      prismaMock.smsSetting.findUnique.mockRejectedValue(new Error('DB_DOWN'))

      await expect(resolveSmsProvider('development')).resolves.toBeInstanceOf(
         LiveSmsProvider
      )
   })

   it('reads the single default row', async () => {
      prismaMock.smsSetting.findUnique.mockResolvedValue({ mode: 'Live' })

      await resolveSmsProvider('development')

      expect(prismaMock.smsSetting.findUnique).toHaveBeenCalledWith({
         where: { id: 'default' },
         select: { mode: true },
      })
   })

   it('refuses a fake row in production', async () => {
      prismaMock.smsSetting.findUnique.mockResolvedValue({ mode: 'Fake' })

      await expect(resolveSmsProvider('production')).rejects.toThrow(
         'FAKE_PROVIDER_FORBIDDEN_IN_PRODUCTION:sms'
      )
   })
})

describe('sendTransactionalSMS', () => {
   it('sends through the resolved adapter', async () => {
      prismaMock.smsSetting.findUnique.mockResolvedValue({ mode: 'Fake' })
      prismaMock.capturedMessage.create.mockResolvedValue({})

      await sendTransactionalSMS({
         Mobile: '09121234567',
         TemplateId: 100_000,
         Parameters: [{ name: 'Code', value: '654321' }],
      })

      expect(prismaMock.capturedMessage.create).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({
               channel: 'sms',
               body: 'الگو #100000 — Code: 654321',
            }),
         })
      )
   })

   it('lets an adapter failure reach the caller', async () => {
      /* The dispatch is not a place to swallow errors: the caller is a route that
         has to tell the customer the code was not sent. */
      prismaMock.smsSetting.findUnique.mockResolvedValue({ mode: 'Fake' })
      prismaMock.capturedMessage.create.mockRejectedValue(new Error('DB_DOWN'))

      await expect(
         sendTransactionalSMS({
            Mobile: '09121234567',
            TemplateId: 1,
            Parameters: [],
         })
      ).rejects.toThrow('DB_DOWN')
   })
})

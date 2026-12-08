/**
 * The email dispatcher.
 *
 * Same shape as the SMS one, and the same fallback rule: an unreadable settings
 * row resolves to Live, because a database fault must not be answered by silently
 * diverting mail into a table nobody is watching.
 */
import { FakeEmailProvider, LiveEmailProvider } from '@/lib/providers/email'
import { resolveEmailProvider } from '@/lib/mail'

import { prismaMock, resetPrismaMock } from '../support/db'

vi.mock('@/lib/prisma', () => import('../support/db').then((m) => m.prismaModule()))

/* The live adapter builds a Nodemailer transport on send, not on construction, but
   the module imports it eagerly. */
vi.mock('nodemailer', () => ({ default: { createTransport: vi.fn() } }))

beforeEach(() => {
   resetPrismaMock()
})

describe('resolveEmailProvider', () => {
   it('returns the fake when the stored mode says Fake', async () => {
      prismaMock.mailSetting.findUnique.mockResolvedValue({ mode: 'Fake' })

      await expect(resolveEmailProvider('development')).resolves.toBeInstanceOf(
         FakeEmailProvider
      )
   })

   it('returns the live adapter when the stored mode says Live', async () => {
      prismaMock.mailSetting.findUnique.mockResolvedValue({ mode: 'Live' })

      await expect(resolveEmailProvider('development')).resolves.toBeInstanceOf(
         LiveEmailProvider
      )
   })

   it('defaults to live when no row exists', async () => {
      /* A fresh install has no `MailSetting` row at all — the wizard only writes
         one if SMTP was configured. That absence is not permission to fake. */
      prismaMock.mailSetting.findUnique.mockResolvedValue(null)

      await expect(resolveEmailProvider('development')).resolves.toBeInstanceOf(
         LiveEmailProvider
      )
   })

   it('defaults to live when the database cannot be read', async () => {
      prismaMock.mailSetting.findUnique.mockRejectedValue(new Error('DB_DOWN'))

      await expect(resolveEmailProvider('development')).resolves.toBeInstanceOf(
         LiveEmailProvider
      )
   })

   it('reads the single default row', async () => {
      prismaMock.mailSetting.findUnique.mockResolvedValue({ mode: 'Live' })

      await resolveEmailProvider('development')

      expect(prismaMock.mailSetting.findUnique).toHaveBeenCalledWith({
         where: { id: 'default' },
         select: { mode: true },
      })
   })

   it('refuses a fake row in production', async () => {
      prismaMock.mailSetting.findUnique.mockResolvedValue({ mode: 'Fake' })

      await expect(resolveEmailProvider('production')).rejects.toThrow(
         'FAKE_PROVIDER_FORBIDDEN_IN_PRODUCTION:email'
      )
   })
})

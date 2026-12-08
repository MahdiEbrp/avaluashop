/**
 * The email providers.
 *
 * The transport factory is the part with a security surface — TLS settings,
 * timeouts, the password — so it is pinned field by field. The fake is pinned for
 * the one property that matters: it stores the whole HTML, not a summary.
 */
import {
   CONNECTION_TIMEOUT_MS,
   FakeEmailProvider,
   GREETING_TIMEOUT_MS,
   SOCKET_TIMEOUT_MS,
   LiveEmailProvider,
   readCapturedEmail,
   transportFor,
} from '@/lib/providers/email'

import { prismaMock, resetPrismaMock } from '../support/db'

/* Declared through `vi.hoisted` because `vi.mock` is lifted above the imports:
   a plain `const` would still be in its temporal dead zone when the factory runs,
   and `mockResolvedValue` on it would silently attach to nothing. */
const { sendMail, loadMailConfiguration } = vi.hoisted(() => ({
   sendMail: vi.fn(),
   loadMailConfiguration: vi.fn(),
}))

vi.mock('@/lib/prisma', () => import('../support/db').then((m) => m.prismaModule()))

/**
 * `createTransport` is mocked to hand back an object with `sendMail`, and its
 * *arguments* are what the transport tests inspect. Nodemailer builds its own
 * options object internally; asserting on that would be testing the library.
 */
const { createTransport } = vi.hoisted(() => ({
   createTransport: vi.fn(),
}))

vi.mock('nodemailer', () => ({
   default: {
      createTransport: (...args: unknown[]) => {
         createTransport(...args)

         return { sendMail }
      },
   },
}))

/* The live adapter resolves its configuration through this, so the test can hand
   it one without a database row. The real function takes the row reader as an
   argument; the mock accepts the call and answers with whatever the test set. */
vi.mock('@/lib/mail-settings', () => ({ loadMailConfiguration }))

beforeEach(() => {
   resetPrismaMock()
   sendMail.mockReset()
   loadMailConfiguration.mockReset()
   createTransport.mockReset()
})

/* `MailConfiguration` uses `undefined` for "not set", not `null`: it is built by a
   loader that spreads optional values, and `source` says where they came from. */
const configuration = {
   service: 'gmail',
   host: undefined,
   port: 587,
   secure: false,
   user: 'shop@example.test',
   pass: 'app-password',
   rejectUnauthorized: true,
   cipher: undefined,
   source: 'database' as const,
}

const mail = {
   name: 'آوالو ناشاپ',
   to: 'customer@example.test',
   subject: 'سفارش شما ثبت شد',
   html: '<h1>ثبت شد</h1>',
}

describe('transportFor', () => {
   it('requires TLS, even on a port that does not imply it', () => {
      /* Shipping mail over a plaintext connection leaks the reset link and the
         password in the AUTH exchange. `requireTLS` is not a default worth
         trusting to the port number. */
      transportFor(configuration)

      const options = createTransport.mock.calls[0][0]

      expect(options.requireTLS).toBe(true)
      expect(options.secure).toBe(false)
   })

   it('bounds every phase of the connection', () => {
      /* A hung SMTP server must not hold a request open forever: the greeting, the
         connection and the socket each get a limit. */
      transportFor(configuration)

      const options = createTransport.mock.calls[0][0]

      expect(options.connectionTimeout).toBe(CONNECTION_TIMEOUT_MS)
      expect(options.greetingTimeout).toBe(GREETING_TIMEOUT_MS)
      expect(options.socketTimeout).toBe(SOCKET_TIMEOUT_MS)
   })

   it('passes the certificate and cipher choices through', () => {
      /* An operator behind a corporate SMTP relay needs to relax verification for
         one host; that decision belongs in settings, not hard-coded. */
      transportFor({
         ...configuration,
         rejectUnauthorized: false,
         cipher: 'TLS_AES_256_GCM_SHA384',
      })

      const options = createTransport.mock.calls[0][0]

      expect(options.tls.rejectUnauthorized).toBe(false)
      expect(options.tls.ciphers).toBe('TLS_AES_256_GCM_SHA384')
   })

   it('omits a host or service that is not configured', () => {
      /* Nodemailer treats an empty string as a host and fails DNS; absent is the
         only safe representation of "not set" — which is `undefined` here, the
         loader's own convention, not `null`. */
      transportFor({ ...configuration, service: undefined, port: undefined })

      const options = createTransport.mock.calls[0][0]

      expect(options).not.toHaveProperty('service')
      expect(options).not.toHaveProperty('port')
   })
})

describe('LiveEmailProvider', () => {
   it('sends through the configured transport', async () => {
      loadMailConfiguration.mockResolvedValue(configuration)
      sendMail.mockResolvedValue({ messageId: 'm1' })

      await new LiveEmailProvider().send(mail)

      expect(sendMail).toHaveBeenCalledWith({
         from: { name: 'آوالو ناشاپ', address: 'shop@example.test' },
         to: 'customer@example.test',
         subject: 'سفارش شما ثبت شد',
         text: 'سفارش شما ثبت شد',
         html: '<h1>ثبت شد</h1>',
      })
   })

   it('refuses to send with no configuration', async () => {
      loadMailConfiguration.mockResolvedValue(null)

      await expect(new LiveEmailProvider().send(mail)).rejects.toThrow(
         'MAIL_SMTP_CREDENTIALS_NOT_CONFIGURED'
      )
      expect(sendMail).not.toHaveBeenCalled()
   })

   it('lets a transport failure through', async () => {
      loadMailConfiguration.mockResolvedValue(configuration)
      sendMail.mockRejectedValue(new Error('EAUTH'))

      await expect(new LiveEmailProvider().send(mail)).rejects.toThrow('EAUTH')
   })
})

describe('FakeEmailProvider', () => {
   it('stores the whole HTML body, not a summary', async () => {
      /* The stored value is what a customer would have received. A summarised
         version would be a different message. */
      prismaMock.capturedMessage.create.mockResolvedValue({})

      await new FakeEmailProvider().send(mail)

      expect(prismaMock.capturedMessage.create).toHaveBeenCalledWith({
         data: {
            channel: 'email',
            recipient: 'customer@example.test',
            subject: 'سفارش شما ثبت شد',
            body: '<h1>ثبت شد</h1>',
            template: null,
         },
      })
   })

   it('reports delivery so the caller proceeds normally', async () => {
      prismaMock.capturedMessage.create.mockResolvedValue({})

      await expect(new FakeEmailProvider().send(mail)).resolves.toEqual({
         delivered: true,
      })
   })

   it('lets a database failure through', async () => {
      prismaMock.capturedMessage.create.mockRejectedValue(new Error('DB_DOWN'))

      await expect(new FakeEmailProvider().send(mail)).rejects.toThrow('DB_DOWN')
   })
})

describe('readCapturedEmail', () => {
   it('reads the email channel newest first', async () => {
      prismaMock.capturedMessage.findMany.mockResolvedValue([])

      await readCapturedEmail()

      expect(prismaMock.capturedMessage.findMany).toHaveBeenCalledWith(
         expect.objectContaining({
            where: { channel: 'email' },
            orderBy: { createdAt: 'desc' },
            take: 50,
         })
      )
   })

   it('accepts a caller limit', async () => {
      prismaMock.capturedMessage.findMany.mockResolvedValue([])

      await readCapturedEmail(3)

      expect(prismaMock.capturedMessage.findMany).toHaveBeenCalledWith(
         expect.objectContaining({ take: 3 })
      )
   })
})

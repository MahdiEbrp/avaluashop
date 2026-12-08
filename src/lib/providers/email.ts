/**
 * The two email adapters.
 *
 * The live one is the existing Nodemailer path — `transportFor` moved here
 * unchanged, so TLS and timeout behaviour cannot drift while the seam is
 * introduced. The fake writes a `CapturedMessage` row instead of opening a
 * socket, which is what lets the whole sign-in and order-notification flow run
 * on a machine with no SMTP server.
 */
import {
   type MailConfiguration,
   loadMailConfiguration,
} from '@/lib/mail-settings'
import prisma from '@/lib/prisma'
import nodemailer from 'nodemailer'

export interface OutboundMail {
   name: string
   to: string
   subject: string
   html: string
}

export interface EmailMessage {
   id: string
   recipient: string
   subject: string | null
   body: string
   template: string | null
   createdAt: Date
}

export interface EmailProvider {
   readonly name: 'smtp' | 'fake'
   send(message: OutboundMail): Promise<unknown>
}

/* A stalled SMTP server must not hold a request (or a cron run) open until the
   platform kills it. */
/* Exported so a test can assert the bounds without restating them — a test that
   hard-codes 10_000 only proves the number was typed twice. */
export const CONNECTION_TIMEOUT_MS = 10_000
export const GREETING_TIMEOUT_MS = 10_000
export const SOCKET_TIMEOUT_MS = 20_000

/**
 * The one place where a Nodemailer transport is built. Every send in the
 * application — transactional mail, OTP codes, the install wizard's delivery
 * test — goes through it, so TLS and timeout behaviour cannot drift apart.
 */
export function transportFor(configuration: MailConfiguration) {
   return nodemailer.createTransport({
      ...(configuration.service ? { service: configuration.service } : {}),
      ...(configuration.host ? { host: configuration.host } : {}),
      ...(configuration.port ? { port: configuration.port } : {}),
      secure: configuration.secure,
      requireTLS: true,
      auth: { user: configuration.user, pass: configuration.pass },
      tls: {
         rejectUnauthorized: configuration.rejectUnauthorized,
         ...(configuration.cipher ? { ciphers: configuration.cipher } : {}),
      },
      connectionTimeout: CONNECTION_TIMEOUT_MS,
      greetingTimeout: GREETING_TIMEOUT_MS,
      socketTimeout: SOCKET_TIMEOUT_MS,
   })
}

/** Reads the stored SMTP row; the resolver keeps the environment fallback. */
export async function readStoredMailSetting() {
   return await prisma.mailSetting.findUnique({
      where: { id: 'default' },
      select: {
         mode: true,
         service: true,
         host: true,
         port: true,
         secure: true,
         user: true,
         passwordEncrypted: true,
      },
   })
}

export async function resolveMailConfig(): Promise<MailConfiguration | null> {
   return await loadMailConfiguration(readStoredMailSetting)
}

/** The live adapter: Nodemailer, unchanged from before the seam. */
export class LiveEmailProvider implements EmailProvider {
   readonly name = 'smtp' as const

   async send({ name, to, subject, html }: OutboundMail) {
      const configuration = await resolveMailConfig()

      if (!configuration) {
         throw new Error('MAIL_SMTP_CREDENTIALS_NOT_CONFIGURED')
      }

      return await transportFor(configuration).sendMail({
         from: { name, address: configuration.user },
         to,
         subject,
         text: subject,
         html,
      })
   }
}

/**
 * The recording adapter.
 *
 * It stores the rendered HTML in `CapturedMessage.body`. That is deliberately
 * the *whole* message: an operator who needs to check what a customer would
 * have received has to see it, and a summarised version would be a different
 * message from the one that was sent.
 */
export class FakeEmailProvider implements EmailProvider {
   readonly name = 'fake' as const

   async send({ to, subject, html }: OutboundMail) {
      await prisma.capturedMessage.create({
         data: {
            channel: 'email',
            recipient: to,
            subject,
            body: html,
            template: null,
         },
      })

      return { delivered: true }
   }
}

/** Newest captured email, for the admin screen and for tests. */
export async function readCapturedEmail(limit = 50): Promise<EmailMessage[]> {
   return await prisma.capturedMessage.findMany({
      where: { channel: 'email' },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
         id: true,
         recipient: true,
         subject: true,
         body: true,
         template: true,
         createdAt: true,
      },
   })
}

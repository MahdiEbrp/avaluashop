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

/* A stalled SMTP server must not hold a request (or a cron run) open until the
   platform kills it. */
const CONNECTION_TIMEOUT_MS = 10_000
const GREETING_TIMEOUT_MS = 10_000
const SOCKET_TIMEOUT_MS = 20_000

/**
 * The one place where a Nodemailer transport is built. Every send in the
 * application — transactional mail, OTP codes, the install wizard's delivery
 * test — goes through it, so TLS and timeout behaviour cannot drift apart.
 */
function transportFor(configuration: MailConfiguration) {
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

/**
 * Reads the stored SMTP row. A database failure propagates into
 * `loadMailConfiguration`, which logs it and still applies the environment
 * fallback, so mail keeps working during a settings-table outage.
 */
async function readStoredMailSetting() {
   return await prisma.mailSetting.findUnique({
      where: { id: 'default' },
      select: {
         service: true,
         host: true,
         port: true,
         secure: true,
         user: true,
         passwordEncrypted: true,
      },
   })
}

/** The effective configuration: stored row first, then `MAIL_SMTP_*`. */
export async function resolveMailConfiguration(): Promise<MailConfiguration | null> {
   return await loadMailConfiguration(readStoredMailSetting)
}

/**
 * Sends transactional email via Nodemailer with strict TLS verification by
 * default and zero credential logging.
 */
export async function sendMail({ name, to, subject, html }: OutboundMail) {
   const configuration = await resolveMailConfiguration()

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

export type MailDeliveryFailure =
   | 'MAIL_SMTP_CREDENTIALS_NOT_CONFIGURED'
   | 'SMTP_AUTH_FAILED'
   | 'SMTP_HOST_NOT_FOUND'
   | 'SMTP_CONNECTION_FAILED'
   | 'SMTP_TLS_FAILED'
   | 'SMTP_RECIPIENT_REJECTED'
   | 'SMTP_SEND_FAILED'

export interface MailDeliveryResult {
   ok: boolean
   /** Where the account that was tried came from. */
   source: 'database' | 'environment' | null
   /** Machine-readable failure; never contains the password or the message. */
   error: MailDeliveryFailure | null
   /** SMTP response code, when the server supplied one. */
   responseCode: number | null
}

/** Socket-level failures that all mean the same thing to the operator. */
const CONNECTION_CODES = new Set(['ETIMEDOUT', 'ECONNECTION', 'ESOCKET'])

function failureOf(error: unknown): MailDeliveryFailure {
   if (error instanceof Error) {
      if (error.message === 'MAIL_SMTP_CREDENTIALS_NOT_CONFIGURED') {
         return 'MAIL_SMTP_CREDENTIALS_NOT_CONFIGURED'
      }

      const code = (error as { code?: unknown }).code

      if (code === 'EAUTH') return 'SMTP_AUTH_FAILED'
      if (code === 'EDNS' || code === 'ENOTFOUND') return 'SMTP_HOST_NOT_FOUND'
      if (CONNECTION_CODES.has(String(code))) {
         return 'SMTP_CONNECTION_FAILED'
      }
      if (code === 'ETLS') return 'SMTP_TLS_FAILED'
   }

   return 'SMTP_SEND_FAILED'
}

function responseCodeOf(info: { response?: unknown }): number | null {
   if (typeof info.response !== 'string') return null

   const code = Number.parseInt(info.response, 10)

   return Number.isInteger(code) ? code : null
}

/**
 * Really delivers a message with an explicit configuration and reports what
 * the server said.
 *
 * This is the primitive behind the install wizard's SMTP test. Unlike the
 * admin OTP route — which logs a delivery failure and still answers 200,
 * because answering differently would leak whether an address is an admin —
 * a test must never pretend: a failure is returned as a failure.
 */
export async function deliverTestMail(input: {
   configuration: MailConfiguration
   from: string
   to: string
   subject: string
   html: string
}): Promise<MailDeliveryResult> {
   try {
      const info = await transportFor(input.configuration).sendMail({
         from: { name: input.from, address: input.configuration.user },
         to: input.to,
         subject: input.subject,
         text: input.subject,
         html: input.html,
      })

      if (Array.isArray(info.rejected) && info.rejected.length > 0) {
         return {
            ok: false,
            source: input.configuration.source,
            error: 'SMTP_RECIPIENT_REJECTED',
            responseCode: responseCodeOf(info),
         }
      }

      return {
         ok: true,
         source: input.configuration.source,
         error: null,
         responseCode: responseCodeOf(info),
      }
   } catch (error) {
      const failure = failureOf(error)
      console.error('[MAIL_TEST_DELIVERY]', failure)

      return {
         ok: false,
         source: input.configuration.source,
         error: failure,
         responseCode: null,
      }
   }
}

/**
 * Delivers a test message using whatever configuration is currently effective
 * (stored row, then environment). Used by the wizard once a configuration has
 * already been persisted.
 */
export async function sendTestMail(input: {
   name: string
   to: string
   subject: string
   html: string
}): Promise<MailDeliveryResult> {
   const configuration = await resolveMailConfiguration()

   if (!configuration) {
      return {
         ok: false,
         source: null,
         error: 'MAIL_SMTP_CREDENTIALS_NOT_CONFIGURED',
         responseCode: null,
      }
   }

   return await deliverTestMail({
      configuration,
      from: input.name,
      to: input.to,
      subject: input.subject,
      html: input.html,
   })
}

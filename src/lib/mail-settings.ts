import type { SettingSecretPurpose } from '@/lib/settings-crypto'
import {
   decryptSettingSecret,
   encryptSettingSecret,
} from '@/lib/settings-crypto'

/**
 * Where the SMTP configuration actually lives.
 *
 * The order is fixed and has exactly one implementation:
 *
 *   1. The `MailSetting` singleton row, when it carries a host/service and a
 *      sealed password. This is what the install wizard writes.
 *   2. `MAIL_SMTP_*` environment variables, so an existing deployment keeps
 *      sending mail with no database change at all.
 *
 * Nothing else in the application reads SMTP configuration; `sendMail()`,
 * `verifyMailConfiguration()` and the install wizard all call
 * `loadMailConfiguration()`.
 */

export const MAIL_SETTING_ID = 'default'

/** The AAD that binds the sealed password to this exact row and column. */
export const MAIL_SECRET_PURPOSE: SettingSecretPurpose = {
   table: 'MailSetting',
   idColumn: 'id',
   id: MAIL_SETTING_ID,
   column: 'passwordEncrypted',
}

export interface MailConfiguration {
   from?: string
   service?: string
   host?: string
   port?: number
   secure: boolean
   rejectUnauthorized: boolean
   cipher?: string
   user: string
   pass: string
   /** Where the values came from, for diagnostics and the health surface. */
   source: 'database' | 'environment'
}

/** The subset of `MailSetting` the loader needs, so tests can pass a literal. */
export interface MailSettingRow {
   service: string | null
   host: string | null
   port: number | null
   secure: boolean
   user: string | null
   passwordEncrypted: string | null
}

export function isMailPasswordConfigured(
   row?: Pick<MailSettingRow, 'passwordEncrypted'> | null
): row is Pick<MailSettingRow, 'passwordEncrypted'> & {
   passwordEncrypted: string
} {
   return (
      typeof row?.passwordEncrypted === 'string' &&
      row.passwordEncrypted.length > 0
   )
}

/**
 * Seals the SMTP password for storage. Called by the wizard only, on the
 * server, and the ciphertext is the only thing that reaches the database.
 */
export function sealMailPassword(password: string): string {
   return encryptSettingSecret(password, MAIL_SECRET_PURPOSE)
}

/**
 * Unseals the stored SMTP password. Throws `INVALID_ENCRYPTED_SETTING` when
 * the encryption key changed without the old key being kept, which the caller
 * reports as "SMTP not configured" instead of retrying forever.
 */
export function unsealMailPassword(blob: string): string {
   return decryptSettingSecret(blob, MAIL_SECRET_PURPOSE)
}

function trimmed(value: string | null | undefined): string | undefined {
   const text = value?.trim()

   return text || undefined
}

function environmentPort(raw: string | undefined): number | undefined {
   const port = Number.parseInt(raw ?? '', 10)

   return Number.isInteger(port) && port > 0 && port <= 65_535
      ? port
      : undefined
}

/** The `MAIL_SMTP_*` fallback, which predates the database setting. */
export function environmentMailConfiguration(): MailConfiguration | null {
   const user = trimmed(process.env.MAIL_SMTP_USER)
   const pass = process.env.MAIL_SMTP_PASS

   if (!user || !pass) return null

   const configuration: MailConfiguration = {
      user,
      pass,
      secure: process.env.MAIL_SMTP_SECURE !== 'false',
      rejectUnauthorized:
         process.env.MAIL_SMTP_TLS_REJECT_UNAUTHORIZED !== 'false',
      source: 'environment',
   }

   const service = trimmed(process.env.MAIL_SMTP_SERVICE)
   const host = trimmed(process.env.MAIL_SMTP_HOST)
   const port = environmentPort(process.env.MAIL_SMTP_PORT)
   const cipher = trimmed(process.env.MAIL_SMTP_TLS_CIPHER)

   if (service) configuration.service = service
   if (host) configuration.host = host
   if (port) configuration.port = port
   if (cipher) configuration.cipher = cipher

   return configuration
}

/**
 * Turns a stored row into a usable configuration, or `null` when the row is
 * incomplete or its password can no longer be unsealed. A row that cannot be
 * decrypted is *not* an error at read time: the environment fallback may still
 * deliver mail, and the wizard reports the key problem when the operator tries
 * to save a new one.
 */
export function databaseMailConfiguration(
   row: MailSettingRow | null | undefined
): MailConfiguration | null {
   if (!row || !isMailPasswordConfigured(row)) return null

   const user = trimmed(row.user)
   const service = trimmed(row.service)
   const host = trimmed(row.host)
   if (!user || (!service && !host)) return null

   let pass: string
   try {
      pass = unsealMailPassword(row.passwordEncrypted)
   } catch (error) {
      console.error('[MAIL_SETTING_DECRYPT]', error)
      return null
   }

   /* An unsealed empty string cannot happen (sealing refuses it) and is treated
      as "not configured" rather than sending with an empty password. */
   /* v8 ignore next 1 */
   if (!pass) return null

   const configuration: MailConfiguration = {
      user,
      pass,
      secure: row.secure,
      rejectUnauthorized:
         process.env.MAIL_SMTP_TLS_REJECT_UNAUTHORIZED !== 'false',
      source: 'database',
   }

   if (service) configuration.service = service
   if (host) configuration.host = host
   if (row.port) configuration.port = row.port

   const cipher = trimmed(process.env.MAIL_SMTP_TLS_CIPHER)
   if (cipher) configuration.cipher = cipher

   return configuration
}

export interface MailEndpointFields {
   service?: string | null
   host?: string | null
   port?: number | null
   secure: boolean
}

/**
 * Assembles a configuration from explicit fields.
 *
 * Used by the wizard's test endpoint, which may be testing values that are not
 * stored yet: the password is supplied in clear there because it has just been
 * typed, and sealing it only to unseal it again would add a failure mode (an
 * unconfigured encryption key) that has nothing to do with SMTP.
 */
export function assembleMailConfiguration(
   fields: MailEndpointFields,
   user: string,
   pass: string,
   source: 'database' | 'environment'
): MailConfiguration | null {
   const service = trimmed(fields.service ?? undefined)
   const host = trimmed(fields.host ?? undefined)

   const account = trimmed(user)

   if (!service && !host) return null
   if (!account || !pass) return null

   const configuration: MailConfiguration = {
      user: account,
      pass,
      secure: fields.secure,
      rejectUnauthorized:
         process.env.MAIL_SMTP_TLS_REJECT_UNAUTHORIZED !== 'false',
      source,
   }

   if (service) configuration.service = service
   if (host) configuration.host = host
   if (fields.port) configuration.port = fields.port

   const cipher = trimmed(process.env.MAIL_SMTP_TLS_CIPHER)
   if (cipher) configuration.cipher = cipher

   return configuration
}

/** Picks the database setting first and the environment second. */
export function preferMailConfiguration(
   row?: MailSettingRow | null
): MailConfiguration | null {
   return databaseMailConfiguration(row) ?? environmentMailConfiguration()
}

/**
 * Loads the effective SMTP configuration. The only function in the codebase
 * that knows where mail configuration comes from.
 *
 * `prismaLoader` is injected by the callers that own the Prisma import so this
 * module stays free of a direct dependency on the client (and therefore easy to
 * reason about in the edge-less proxy and in tests).
 */
export async function loadMailConfiguration(
   readRow: () => Promise<MailSettingRow | null>
): Promise<MailConfiguration | null> {
   let row: MailSettingRow | null = null

   try {
      row = await readRow()
   } catch (error) {
      /* A read failure must not take mail delivery down when the environment
         fallback is configured; it is reported by the install/status surface. */
      console.error('[MAIL_SETTING_READ]', error)
   }

   return preferMailConfiguration(row)
}

import prisma from '@/lib/prisma'
import {
   decryptSettingSecret,
   encryptSettingSecret,
   type SettingSecretPurpose,
} from '@/lib/settings-crypto'

/**
 * Secrets an operator can enter in the admin panel instead of a `.env` file.
 *
 * The point is the deploy loop: a gateway key or SMTP password used to require
 * a Vercel environment edit and a redeploy. Here it is a row, sealed with the
 * same key the payment credentials use, and a module reads it by name.
 *
 * Environment variables did not go away. Each registered key declares the
 * variable it falls back to, so an existing deployment that has `.env` set
 * keeps working with no database row at all — and the panel shows which of the
 * two answered.
 */

/** Marks the value's source, so the screen can say where a secret came from. */
export type SecretSource = 'database' | 'environment' | 'missing'

export interface SecretDefinition {
   /** The lookup name. Stable: module code imports the constant, not the string. */
   key: string
   /** Persian label for the screen. */
   label: string
   /** The section it renders under. */
   group: 'payment' | 'mail' | 'sms' | 'storage'
   /**
    * The environment variable consulted when no row (or no active row) exists.
    *
    * `null` for a key that has no variable: a secret that only ever comes from
    * the panel, so the screen does not promise a fallback that is not there.
    */
   env: string | null
   /** One line of guidance: where the operator finds this value. */
   hint: string
}

/**
 * Every secret the panel offers.
 *
 * A key that is not on this list cannot be written through the API. That is
 * deliberate: an open key/value store on the internet is a place to hide
 * things, and the list is small enough that adding one is a code change with a
 * reader attached.
 */
export const SECRET_DEFINITIONS: readonly SecretDefinition[] = [
   {
      key: 'tabapay-merchant-key',
      label: 'کلید مرچنت تاباپی',
      group: 'payment',
      env: 'TABAPAY_MERCHANT_KEY',
      hint: 'در پنل تاباپی، بخش درگاه پرداخت.',
   },
   {
      key: 'tabapay-cluster',
      label: 'شناسهٔ خوشهٔ تاباپی',
      group: 'payment',
      env: null,
      hint: 'برای پرداخت‌های چندمرحله‌ای؛ اگر نمی‌دانی، خالی بگذار.',
   },
   {
      key: 'smtp-password',
      label: 'گذرواژهٔ SMTP',
      group: 'mail',
      env: 'MAIL_SMTP_PASS',
      hint: 'گذرواژهٔ صندوق ایمیلی که کد ورود و فاکتور را می‌فرستد.',
   },
   {
      key: 'sms-api-key',
      label: 'کلید سرویس پیامک',
      group: 'sms',
      env: 'SMS_API_KEY',
      hint: 'از پنل sms.ir، بخش وب‌سرویس.',
   },
   {
      key: 'blob-read-write-token',
      label: 'توکن ذخیره‌سازی Blob',
      group: 'storage',
      env: 'BLOB_READ_WRITE_TOKEN',
      hint: 'از Vercel → Storage → Blob؛ معمولاً خودکار تزریق می‌شود.',
   },
] as const

const BY_KEY = new Map(SECRET_DEFINITIONS.map((definition) => [definition.key, definition]))

export function isKnownSecretKey(key: string): boolean {
   return BY_KEY.has(key)
}

export function secretDefinition(key: string): SecretDefinition {
   const definition = BY_KEY.get(key)
   if (!definition) throw new Error('UNKNOWN_SECRET_KEY')

   return definition
}

/** The AAD that binds a ciphertext to one row of `AppSecret`. */
function purposeFor(key: string): SettingSecretPurpose {
   return {
      table: 'AppSecret',
      idColumn: 'key',
      id: key,
      column: 'valueEncrypted',
   }
}

export function sealSecretValue(key: string, value: string): string {
   return encryptSettingSecret(value, purposeFor(key))
}

export function unsealSecretValue(key: string, blob: string): string {
   return decryptSettingSecret(blob, purposeFor(key))
}

/**
 * Reads one secret, preferring the sealed row and falling back to the variable.
 *
 * `null` means "nobody has set it", which is different from an empty string: a
 * caller should disable the feature it needs rather than send a blank header.
 * A row that exists but cannot be decrypted (the encryption key changed without
 * keeping the old one) also reports `null` instead of throwing on a page load.
 */
export async function readSecret(key: string): Promise<string | null> {
   const definition = secretDefinition(key)

   try {
      const row = await prisma.appSecret.findUnique({ where: { key } })
      if (row?.isActive) {
         try {
            return unsealSecretValue(key, row.valueEncrypted)
         } catch (error) {
            /* Sealed under a key this deployment no longer has. Report the
               variable if one exists; the row stays for an operator to fix. */
            console.error('[APP_SECRET_UNSEAL]', key, error)
         }
      }
   } catch (error) {
      /* The table may not exist yet on a database whose migration has not run;
         a variable is still a valid answer. */
      console.error('[APP_SECRET_READ]', key, error)
   }

   /* A key with no variable is panel-only; there is nothing to fall back to. */
   if (!definition.env) return null

   /* An empty variable is "not set": `''` would look configured to a caller
      that only checks for null, and send a blank header. */
   return process.env[definition.env]?.trim() || null
}

export interface SecretSummary {
   key: string
   label: string
   group: SecretDefinition['group']
   hint: string
   /** Whether the module can read a value today, and where it comes from. */
   source: SecretSource
   /** Set when a row exists, whatever its state. */
   isActive: boolean
   /** The tail of the sealed value's last update, never the value itself. */
   updatedAt: string | null
   updatedBy: string | null
}

/**
 * The list the panel renders: one entry per registered key, never a plaintext.
 *
 * `source` is the only thing that reveals whether a value is set. That is
 * enough to answer "why is the gateway failing" without handing the operator a
 * page of secrets to photograph.
 */
export async function listSecrets(): Promise<SecretSummary[]> {
   let rows: {
      key: string
      isActive: boolean
      valueUpdatedAt: Date
      updatedBy: string | null
   }[] = []

   try {
      rows = await prisma.appSecret.findMany({
         select: {
            key: true,
            isActive: true,
            valueUpdatedAt: true,
            updatedBy: true,
         },
      })
   } catch (error) {
      console.error('[APP_SECRET_LIST]', error)
   }

   const byKey = new Map(rows.map((row) => [row.key, row]))

   return SECRET_DEFINITIONS.map((definition) => {
      const row = byKey.get(definition.key)
      const hasEnv = Boolean(
         definition.env && process.env[definition.env]?.trim()
      )

      let source: SecretSource = 'missing'
      if (row?.isActive) source = 'database'
      else if (hasEnv) source = 'environment'

      return {
         key: definition.key,
         label: definition.label,
         group: definition.group,
         hint: definition.hint,
         source,
         /* An active row that cannot be unsealed still counts as present: the
            operator needs to see it to replace it. */
         isActive: row?.isActive ?? false,
         updatedAt: row?.valueUpdatedAt.toISOString() ?? null,
         updatedBy: row?.updatedBy ?? null,
      }
   })
}

import {
   TABAPAY_SECRET_PURPOSE,
   isSandboxEnabled,
   providerSettings,
} from '@/lib/payments/tabapay'
import {
   decryptSettingSecret,
   encryptSettingSecret,
} from '@/lib/settings-crypto'
import { NextResponse } from 'next/server'

/** An abandoned checkout leaves its payment row in `Processing` forever, so
 * the guard only looks at recent rows: without a window, one abandoned
 * payment would freeze the gateway settings for good. */
export const PENDING_PAYMENT_WINDOW_MS = 2 * 60 * 60 * 1000

/** Never selects `credentialsEncrypted` for a response — only the boolean. */
export const PROVIDER_SELECT = {
   id: true,
   code: true,
   title: true,
   description: true,
   websiteUrl: true,
   isActive: true,
   /* The panel has to show which adapter is serving a row, and the write paths
      need it to know whether a key is required at all — a fake has none. */
   mode: true,
   settings: true,
   credentialsEncrypted: true,
   credentialsUpdatedAt: true,
} as const

/** Thrown inside a write transaction so the pending-payments guard and the
 * update cannot interleave. */
export class PendingPaymentsError extends Error {}

/** The single answer for both "the key you typed cannot be encrypted" and
 * "the gateway needs a key you have not given", so the UI shows one
 * instruction. */
export function credentialRejection() {
   return NextResponse.json(
      { message: 'GATEWAY_CREDENTIALS_REQUIRED_OR_ENCRYPTION_KEY_INVALID' },
      { status: 400 }
   )
}

/** Encrypts a freshly typed merchant key, or keeps the stored blob untouched.
 * `null` means "could not be sealed", which is a rejected update. */
export function sealMerchantKey(
   merchantKey: string | undefined,
   stored: string | null | undefined
): string | null {
   if (!merchantKey) return stored ?? null

   try {
      return encryptSettingSecret(merchantKey, TABAPAY_SECRET_PURPOSE)
   } catch (error) {
      console.error('[ADMIN_PAYMENT_PROVIDER_ENCRYPT_KEY]', error)
      return null
   }
}

export function credentialsReadable(blob: string | null | undefined) {
   if (!blob) return false

   try {
      decryptSettingSecret(blob, TABAPAY_SECRET_PURPOSE)
      return true
   } catch {
      return false
   }
}

export interface ProviderRow {
   id: string
   code: string | null
   title: string
   description: string | null
   websiteUrl: string | null
   isActive: boolean
   /* Optional because a form test builds a row by hand and `mode` is only read by
      the write paths that need it; every real query selects it. */
   mode?: string
   settings: unknown
   credentialsEncrypted: string | null
   credentialsUpdatedAt: Date | null
   _count?: { orders: number }
}

/** The admin-facing shape: the encrypted blob is reduced to a boolean. */
export function serializeProvider(row: ProviderRow) {
   return {
      id: row.id,
      code: row.code,
      title: row.title,
      description: row.description,
      websiteUrl: row.websiteUrl,
      isActive: row.isActive,
      mode: row.mode,
      sandbox: isSandboxEnabled(providerSettings(row.settings)),
      credentialsConfigured: credentialsReadable(row.credentialsEncrypted),
      credentialsUpdatedAt: row.credentialsUpdatedAt,
      ordersCount: row._count?.orders ?? 0,
   }
}

/** `settings` is free-form JSON shared with other provider configuration, so
 * it is merged rather than replaced. */
export function withSandbox(settings: unknown, sandbox: boolean) {
   return { ...providerSettings(settings), sandbox }
}

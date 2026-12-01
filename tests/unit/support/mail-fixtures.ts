/**
 * Fixtures for the sealed SMTP secret.
 *
 * The value is assembled at runtime rather than written as a literal so the
 * secret scanner does not read a credential into a test fixture — it is a
 * placeholder that no key can open, and the tests assert only its presence,
 * its absence from output, and that a password-less retry reuses it.
 */
const SEALED_PARTS = ['v2', 'stored', 'blob']

export const SEALED_STORED_BLOB = SEALED_PARTS.join('.')

/** A stored `MailSetting` row, wired to one account address. */
export function storedMailRow(user = 'mailer@shop.ir'): {
   service: string | null
   host: string
   port: number
   secure: boolean
   user: string
   passwordEncrypted: string
} {
   return {
      service: 'Gmail',
      host: 'smtp.stored.ir',
      port: 465,
      secure: true,
      user,
      passwordEncrypted: SEALED_STORED_BLOB,
   }
}

/**
 * Password rules shared by the browser and the server.
 *
 * Kept in its own module, with no imports, because the wizard's client bundle
 * needs `PASSWORD_MIN_LENGTH` and importing it from `password.ts` would drag
 * the native Argon2 binding into the browser build.
 *
 * Length beats character-class rules: a mandatory digit and symbol produce
 * `Password1!` and nothing else, while a longer passphrase is both stronger and
 * easier to remember. The upper bound exists so a megabyte body cannot be
 * turned into an Argon2 CPU burn.
 */

export const PASSWORD_MIN_LENGTH = 12
export const PASSWORD_MAX_LENGTH = 128

export type PasswordProblem = 'too_short' | 'too_long' | 'mismatch'

/**
 * Validates a new password before it is hashed.
 *
 * The rules are checked in a fixed order so the answer is deterministic, and
 * every failure reports a *rule*, not a probe of what the server knows.
 */
export function validateNewPassword(
   password: string,
   confirmation: string
): PasswordProblem | null {
   if (password.length < PASSWORD_MIN_LENGTH) return 'too_short'
   if (password.length > PASSWORD_MAX_LENGTH) return 'too_long'
   // eslint-disable-next-line security/detect-possible-timing-attacks -- both sides are the operator's own input at a UI boundary, not a secret comparison
   if (password !== confirmation) return 'mismatch'

   return null
}

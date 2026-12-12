import { createHash, randomInt, timingSafeEqual } from 'node:crypto'

/**
 * One-time recovery codes for an administrator who has no e-mail.
 *
 * The problem this solves is a lockout, not a convenience: every other way into
 * an administrator account — the mailed reset link, the OTP door — needs a
 * mailbox. An operator who owns the deployment and has no working SMTP has no
 * way in at all, and the honest answer used to be "edit the database".
 *
 * Why ten codes of six random bytes rather than one secret:
 *
 *   - They are shown exactly once, at the moment a password is set, because
 *     that is the only moment the plaintext exists. Nothing in the database
 *     can regenerate them.
 *   - Each is single-use. Using one drops it from the row, so a code that was
 *     seen over a shoulder is worth nothing twice.
 *   - Six bytes (48 bits) of `randomInt` output, rendered in Crockford's
 *     base32 alphabet without `I`, `L`, `O` and `U`. Those four are the
 *     characters that turn a handwritten code into a support ticket (`0`/`O`,
 *     `1`/`I`/`l`), and `U` keeps the output from spelling an unfortunate word.
 *   - Stored as SHA-256, never plaintext. A read of the row cannot sign in.
 *
 * The hash is deliberately unsalted and cheap. These are high-entropy random
 * values, not human passwords, so a per-row salt buys nothing against the only
 * attack that matters (an offline guess of a 48-bit value) while making the
 * `WHERE hash IN (...)` lookup impossible. Constant-time comparison of the
 * resulting digest covers the timing side of the same question.
 */

/** How many codes a single rotation issues. */
export const RECOVERY_CODE_COUNT = 10

/**
 * Characters per code. Twelve of a 32-symbol alphabet is 60 bits of entropy —
 * for comparison, a 12-character random password from 62 symbols is ~71 bits,
 * and this is a value typed once from a sheet of paper, not a daily secret.
 */
export const RECOVERY_CODE_LENGTH = 12

/**
 * Crockford base32, minus the ambiguous letters, in lower case.
 *
 * Written as the alphabet it is, with an explicit suppression: the scanner
 * cannot tell a 32-symbol alphabet from a credential, and the literal is the
 * most readable form of the thing the code actually depends on.
 */
// eslint-disable-next-line no-secrets/no-secrets -- a base32 alphabet, not a secret
const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz'

/** Recorded on every row that has codes, so a format change is detectable. */
export const RECOVERY_CODE_VERSION = 'sha256.v1'

/**
 * What the sign-in page tells the operator to type, and what the route parses
 * back out. Lower case, no dashes: the UI may group them visually, the value
 * that travels is this one.
 */
export function normalizeRecoveryCode(input: string): string {
   return input.toLowerCase().replaceAll(/[^0-9a-z]/g, '')
}

/** Exported so a conditional write can name exactly one stored digest. */
export function hashRecoveryCode(code: string): string {
   return createHash('sha256').update(normalizeRecoveryCode(code)).digest('hex')
}

/**
 * Issues `count` codes. The plaintext is returned to be shown once; only
 * `hashRecoveryCodes` of the same values is ever stored.
 */
export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
   const codes = new Set<string>()

   while (codes.size < count) {
      let code = ''
      for (let character = 0; character < RECOVERY_CODE_LENGTH; character += 1) {
         /* `randomInt` is the CSPRNG, not `Math.random`: a guessable recovery
            code is a permanent password, which is exactly what this must not
            be. */
         code += ALPHABET[randomInt(ALPHABET.length)]
      }
      codes.add(code)
   }

   return [...codes]
}

/** The value stored in `User.recoveryCodeHashes`. Order is not meaningful. */
export function hashRecoveryCodes(codes: readonly string[]): string[] {
   return codes.map((code) => hashRecoveryCode(code))
}

/**
 * Index of the matching stored hash, or `-1`.
 *
 * Every stored digest is compared, and with `timingSafeEqual` rather than
 * `includes`, so a wrong code costs the same whether it shares a prefix with a
 * real one or not. Both sides are fixed-length hex, so the buffers are equal
 * length by construction and `timingSafeEqual` cannot throw here.
 */
export function findRecoveryCodeIndex(
   storedHashes: readonly string[],
   candidate: string
): number {
   const digest = Buffer.from(hashRecoveryCode(candidate), 'hex')

   return storedHashes.findIndex((stored) => {
      const other = Buffer.from(stored, 'hex')
      if (other.length !== digest.length) return false

      return timingSafeEqual(digest, other)
   })
}

/** The stored list without the used code — single use is what makes them safe. */
export function withoutRecoveryCode(
   storedHashes: readonly string[],
   index: number
): string[] {
   return storedHashes.filter((_, position) => position !== index)
}

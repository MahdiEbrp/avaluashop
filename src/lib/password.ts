import { type Options, hash, verify } from '@node-rs/argon2'

export {
   type PasswordProblem,
   PASSWORD_MAX_LENGTH,
   PASSWORD_MIN_LENGTH,
   validateNewPassword,
} from '@/lib/password-policy'

/**
 * Administrator password hashing.
 *
 * Argon2id is the current OWASP recommendation for password storage: the hybrid
 * mode defeats both the GPU/ASIC search that kills `sha256` and the
 * side-channel weakness of plain Argon2i. Parameters follow OWASP's minimum
 * (19 MiB, t=2, p=1) and are encoded in the hash string itself, so raising them
 * later only affects new hashes and verification keeps working.
 *
 * `@node-rs/argon2` is a prebuilt native binding: no compiler is needed at
 * install time and it runs in the Node.js runtime used by route handlers.
 */

/* `Algorithm.Argon2id` is 2. The numeric literal is used because the package
   declares that enum as `const enum` and this project compiles with
   `isolatedModules`, which forbids reading ambient const enums. */
export const ARGON2_ID = 2

export const ARGON2_PARAMETERS: Options = {
   // eslint-disable-next-line @typescript-eslint/no-unsafe-enum-assignment -- `Algorithm` is a const enum, unreadable under isolatedModules; 2 *is* Argon2id
   algorithm: ARGON2_ID,
   memoryCost: 19_456,
   timeCost: 2,
   parallelism: 1,
   outputLen: 32,
}

export function hashPassword(password: string): Promise<string> {
   return hash(password, ARGON2_PARAMETERS)
}

/**
 * Constant-time verification. A stored hash that cannot be parsed (a truncated
 * column, a hash written by a different algorithm) is a *failed* login, never
 * an exception that reaches the caller's generic error path: the two must be
 * indistinguishable to an attacker.
 */
export async function verifyPassword(
   storedHash: string,
   password: string
): Promise<boolean> {
   if (!storedHash.startsWith('$argon2')) return false

   try {
      return await verify(storedHash, password)
   } catch {
      return false
   }
}

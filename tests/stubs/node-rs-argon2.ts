/**
 * `@node-rs/argon2` double.
 *
 * The real package is a prebuilt native binding; loading it in every worker of
 * a suite that boots hundreds of times is pure overhead, and password hashing
 * is not what a unit test asserts. The double keeps the *contract*: a digest
 * that only the right password verifies, a wrong password that fails, and a
 * malformed digest that fails instead of throwing.
 *
 * The plaintext never appears verbatim in the digest (it is encoded), and a
 * counter is mixed in so hashing the same password twice yields two different
 * digests — the salt property the callers assume.
 */
export const Algorithm = { Argon2d: 0, Argon2i: 1, Argon2id: 2 }

/* A syntactically valid Argon2id prefix; the payload after it is the digest. */
const SALT_B64 = 'c2FsdHNhbHRzYWx0c2FsdA'
const PREFIX = `$argon2id$v=19$m=19456,t=2,p=1$${SALT_B64}$`

let counter = 0

interface Payload {
   password: string
   salt: number
}

function decode(stored: string): Payload | null {
   if (!stored.startsWith(PREFIX)) return null

   try {
      const parsed = JSON.parse(
         Buffer.from(stored.slice(PREFIX.length), 'base64').toString('utf8')
      ) as Partial<Payload>

      return typeof parsed.password === 'string' ? (parsed as Payload) : null
   } catch {
      return null
   }
}

export function hash(password: string): Promise<string> {
   counter += 1

   const payload: Payload = { password, salt: counter }

   return Promise.resolve(
      `${PREFIX}${Buffer.from(JSON.stringify(payload)).toString('base64')}`
   )
}

export function verify(stored: string, password: string): Promise<boolean> {
   const payload = decode(stored)

   if (!payload) return Promise.reject(new Error('INVALID_HASH'))

   return Promise.resolve(payload.password === password)
}

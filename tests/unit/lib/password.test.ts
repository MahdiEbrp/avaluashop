import {
   ARGON2_ID,
   ARGON2_PARAMETERS,
   PASSWORD_MAX_LENGTH,
   PASSWORD_MIN_LENGTH,
   hashPassword,
   validateNewPassword,
   verifyPassword,
} from '@/lib/password'

describe('password hashing parameters', () => {
   it('uses Argon2id with the OWASP minimum cost', () => {
      expect(ARGON2_ID).toBe(2)
      expect(ARGON2_PARAMETERS).toEqual({
         algorithm: 2,
         memoryCost: 19_456,
         timeCost: 2,
         parallelism: 1,
         outputLen: 32,
      })
   })
})

describe('hashPassword / verifyPassword', () => {
   it('produces a salted digest that verifies and never reveals the password', async () => {
      const first = await hashPassword('correct horse battery staple')
      const second = await hashPassword('correct horse battery staple')

      expect(first.startsWith('$argon2id$')).toBe(true)
      /* Never the plaintext, and a fresh salt per hash: two identical
         passwords must not produce the same digest. */
      expect(first).not.toContain('correct horse battery staple')
      expect(first).not.toBe(second)

      await expect(
         verifyPassword(first, 'correct horse battery staple')
      ).resolves.toBe(true)
      await expect(verifyPassword(first, 'wrong password')).resolves.toBe(false)
   })

   it('treats an unparsable digest as a failed login, not an exception', async () => {
      await expect(verifyPassword('not-a-hash', 'x')).resolves.toBe(false)
      await expect(verifyPassword('', 'x')).resolves.toBe(false)
      /* A truncated Argon2 string passes the prefix check and then fails. */
      await expect(verifyPassword('$argon2id$garbage', 'x')).resolves.toBe(
         false
      )
   })
})

describe('validateNewPassword', () => {
   it('accepts a long matching password', () => {
      expect(
         validateNewPassword('a'.repeat(PASSWORD_MIN_LENGTH), 'a'.repeat(12))
      ).toBeNull()
   })

   it('rejects a short, an over-long and a mismatched password in that order', () => {
      expect(validateNewPassword('short', 'short')).toBe('too_short')
      expect(
         validateNewPassword('a'.repeat(PASSWORD_MAX_LENGTH + 1), 'other')
      ).toBe('too_long')
      expect(
         validateNewPassword('a'.repeat(PASSWORD_MIN_LENGTH), 'b'.repeat(12))
      ).toBe('mismatch')
   })

   it('bounds the length on both ends', () => {
      expect(validateNewPassword('a'.repeat(11), 'a'.repeat(11))).toBe(
         'too_short'
      )
      expect(
         validateNewPassword(
            'a'.repeat(PASSWORD_MAX_LENGTH),
            'a'.repeat(PASSWORD_MAX_LENGTH)
         )
      ).toBeNull()
   })
})

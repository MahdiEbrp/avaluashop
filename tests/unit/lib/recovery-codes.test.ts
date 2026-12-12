/**
 * `src/lib/recovery-codes`.
 *
 * The properties that make a ten-line sheet of paper an acceptable substitute
 * for a mailbox, each pinned by a test: the codes are unpredictable, they are
 * stored only as digests, a digest matches exactly one code, and a used code is
 * gone. A regression in any of these is a permanent way into an administrator
 * account, so none of them is left to "obviously works".
 */
import {
   RECOVERY_CODE_COUNT,
   RECOVERY_CODE_LENGTH,
   RECOVERY_CODE_VERSION,
   findRecoveryCodeIndex,
   generateRecoveryCodes,
   hashRecoveryCode,
   hashRecoveryCodes,
   normalizeRecoveryCode,
   withoutRecoveryCode,
} from '@/lib/recovery-codes'

describe('generateRecoveryCodes', () => {
   it('issues ten distinct codes by default', () => {
      const codes = generateRecoveryCodes()

      expect(codes).toHaveLength(RECOVERY_CODE_COUNT)
      expect(new Set(codes).size).toBe(RECOVERY_CODE_COUNT)
   })

   it('uses only the unambiguous alphabet', () => {
      /* `i`, `l`, `o`, `u` are absent on purpose: a handwritten code that reads
         `0O` or `1I` is a support ticket, and `u` keeps the output from
         spelling something unfortunate. */
      /* The pattern is built from a constant length, not from data. */
      // eslint-disable-next-line security/detect-non-literal-regexp -- fixed-length constant
      const unambiguous = new RegExp(
         `^[0-9abcdefghjkmnpqrstvwxyz]{${RECOVERY_CODE_LENGTH}}$`
      )
      for (const code of generateRecoveryCodes(50)) {
         expect(code).toMatch(unambiguous)
      }
   })

   it('does not repeat itself across calls', () => {
      const first = new Set(generateRecoveryCodes())
      const second = generateRecoveryCodes()

      expect(second.some((code) => first.has(code))).toBe(false)
   })

   it('honours an explicit count', () => {
      expect(generateRecoveryCodes(3)).toHaveLength(3)
   })
})

describe('normalizeRecoveryCode', () => {
   it('accepts what a human types: case, spaces and dashes', () => {
      expect(normalizeRecoveryCode('  AB12-cd34 ')).toBe('ab12cd34')
   })

   it('keeps the code itself unchanged', () => {
      const [code] = generateRecoveryCodes(1)

      /* Codes are generated in lower case; normalization never changes one. */
      expect(normalizeRecoveryCode(code)).toBe(code)
      expect(normalizeRecoveryCode(code.toUpperCase())).toBe(code)
   })
})

describe('hashRecoveryCode', () => {
   it('is a sha-256 digest and never the code', () => {
      const [code] = generateRecoveryCodes(1)
      const digest = hashRecoveryCode(code)

      expect(digest).toMatch(/^[0-9a-f]{64}$/)
      expect(digest).not.toContain(code)
      expect(digest).toBe(hashRecoveryCode(code.toUpperCase()))
   })

   it('hashes a whole list', () => {
      expect(hashRecoveryCodes(['a', 'b'])).toEqual([
         hashRecoveryCode('a'),
         hashRecoveryCode('b'),
      ])
   })

   it('names the format so a change is detectable', () => {
      expect(RECOVERY_CODE_VERSION).toBe('sha256.v1')
   })
})

describe('findRecoveryCodeIndex', () => {
   it('finds the stored digest for the right code', () => {
      const codes = generateRecoveryCodes()
      const stored = hashRecoveryCodes(codes)

      expect(findRecoveryCodeIndex(stored, codes[3])).toBe(3)
   })

   it('accepts the code the way an operator retypes it', () => {
      const [code] = generateRecoveryCodes(1)

      expect(
         findRecoveryCodeIndex(hashRecoveryCodes([code]), `${code.slice(0, 4)}-${code.slice(4)}`)
      ).toBe(0)
   })

   it('answers -1 for a wrong code, an empty list and a foreign digest', () => {
      const [code] = generateRecoveryCodes(1)

      expect(findRecoveryCodeIndex(hashRecoveryCodes([code]), 'not-a-code')).toBe(-1)
      expect(findRecoveryCodeIndex([], code)).toBe(-1)
      /* A truncated or non-hex row must not throw out of the comparison. */
      expect(findRecoveryCodeIndex(['abcd'], code)).toBe(-1)
   })
})

describe('withoutRecoveryCode', () => {
   it('removes exactly the used code', () => {
      const stored = hashRecoveryCodes(generateRecoveryCodes())

      expect(withoutRecoveryCode(stored, 0)).toEqual(stored.slice(1))
      expect(withoutRecoveryCode(stored, 0)).toHaveLength(stored.length - 1)
   })

   it('is a no-op for an index that does not exist', () => {
      expect(withoutRecoveryCode(['a', 'b'], 9)).toEqual(['a', 'b'])
   })
})

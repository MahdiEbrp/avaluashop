/**
 * The three states of a user account.
 *
 * This is small enough to look obvious, which is why it is worth pinning: the
 * order of the checks decides the result for an account that is both banned and
 * unverified, and the collapse of "neither email nor phone confirmed" into
 * `unverified` is the case a support person looks for. A column that showed a
 * banned-but-unverified account as "unverified" would send them to resend a
 * verification mail that cannot help.
 */
import { describe, expect, it } from 'vitest'

import {
   userStatusBadgeTone,
   userStatusTone,
} from '@/components/admin/ui/status-badge'

const account = (overrides: Partial<Parameters<typeof userStatusTone>[0]>) => ({
   isBanned: false,
   isEmailVerified: true,
   isPhoneVerified: false,
   ...overrides,
})

describe('userStatusTone', () => {
   it('is active when either contact is verified', () => {
      expect(userStatusTone(account({}))).toBe('active')
      expect(
         userStatusTone(account({ isEmailVerified: false, isPhoneVerified: true }))
      ).toBe('active')
   })

   it('is unverified when neither is', () => {
      expect(
         userStatusTone(
            account({ isEmailVerified: false, isPhoneVerified: false })
         )
      ).toBe('unverified')
   })

   it('reports banned ahead of unverified', () => {
      /* Both are true; "banned" is the fact that matters, and the other one is
         noise while the account cannot be used at all. */
      expect(
         userStatusTone(
            account({
               isBanned: true,
               isEmailVerified: false,
               isPhoneVerified: false,
            })
         )
      ).toBe('banned')
   })
})

describe('userStatusBadgeTone', () => {
   it('keeps the three states visually distinct', () => {
      expect(userStatusBadgeTone(account({}))).toBe('success')
      expect(
         userStatusBadgeTone(
            account({ isEmailVerified: false, isPhoneVerified: false })
         )
      ).toBe('warning')
      expect(userStatusBadgeTone(account({ isBanned: true }))).toBe('danger')
   })
})

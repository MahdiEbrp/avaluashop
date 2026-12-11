/**
 * The lock-out rules (P6.3).
 *
 * Each case is a way a shop can lose access to its own panel. They are pure
 * functions, so the test is the specification: given these roles and this
 * installation, is the change allowed, and if not, which sentence does the
 * operator see?
 */
import {
   accessRefusal,
   exceedsAuthority,
   type AccessSubject,
} from '@/lib/admin/access-rules'

const subject = (overrides: Partial<AccessSubject> = {}): AccessSubject => ({
   userId: 'u2',
   roleIds: ['admin'],
   primaryOwnerId: 'u1',
   otherOwnersAfter: 1,
   ...overrides,
})

describe('the primary owner', () => {
   it('cannot be demoted by anyone', () => {
      /* The account the install wizard made. If this were takeable, a single
         stolen session would be enough to own the shop permanently. */
      expect(
         accessRefusal(
            subject({ userId: 'u1', roleIds: ['owner'], nextRoleIds: ['support'] }),
            'demote',
            'u1'
         )
      ).toBe('PRIMARY_OWNER_IMMUTABLE')
   })

   it('cannot be deleted, not even by itself', () => {
      expect(
         accessRefusal(subject({ userId: 'u1', roleIds: ['owner'] }), 'delete', 'u1')
      ).toBe('PRIMARY_OWNER_IMMUTABLE')
   })

   it('is not identified when the wizard has not run', () => {
      /* Before an installation completes there is no primary owner; the
         last-owner rule still applies. */
      expect(
         accessRefusal(
            subject({ roleIds: ['owner'], primaryOwnerId: null, otherOwnersAfter: 1 }),
            'demote',
            'someone-else'
         )
      ).toBeNull()
   })
})

describe('the last owner', () => {
   it('cannot be demoted while they are the only one', () => {
      expect(
         accessRefusal(
            subject({
               roleIds: ['owner'],
               nextRoleIds: ['admin'],
               otherOwnersAfter: 0,
            }),
            'demote',
            'u3'
         )
      ).toBe('LAST_OWNER')
   })

   it('can be demoted when another owner remains', () => {
      expect(
         accessRefusal(
            subject({
               roleIds: ['owner'],
               nextRoleIds: ['admin'],
               otherOwnersAfter: 1,
            }),
            'demote',
            'u3'
         )
      ).toBeNull()
   })

   it('does not object to a demotion that keeps ownership', () => {
      /* `owner` → `owner`+`admin`: still reaches settings, so nobody is lost. */
      expect(
         accessRefusal(
            subject({
               roleIds: ['owner'],
               nextRoleIds: ['owner'],
               otherOwnersAfter: 0,
            }),
            'demote',
            'u3'
         )
      ).toBeNull()
   })

   it('blocks banning or deleting the last owner too', () => {
      const only = subject({ roleIds: ['owner'], otherOwnersAfter: 0 })

      expect(accessRefusal(only, 'ban', 'u3')).toBe('LAST_OWNER')
      expect(accessRefusal(only, 'delete', 'u3')).toBe('LAST_OWNER')
   })

   it('does not apply to an account that was never an owner', () => {
      expect(
         accessRefusal(
            subject({ roleIds: ['support'], otherOwnersAfter: 0 }),
            'delete',
            'u3'
         )
      ).toBeNull()
   })
})

describe('acting on yourself', () => {
   it('refuses any access change, even one that would be harmless', () => {
      expect(
         accessRefusal(subject({ userId: 'u5', roleIds: ['support'] }), 'delete', 'u5')
      ).toBe('SELF_ACCESS_CHANGE')
   })

   it('names the immutability of the primary owner first', () => {
      /* Both rules apply; the operator should be told the one that cannot be
         worked around. */
      expect(
         accessRefusal(
            subject({ userId: 'u1', roleIds: ['owner'], primaryOwnerId: 'u1' }),
            'delete',
            'u1'
         )
      ).toBe('PRIMARY_OWNER_IMMUTABLE')
   })
})

describe('exceedsAuthority', () => {
   it('allows a role at the actor’s own rank', () => {
      /* An owner handing `owner` to a second account is how a shop gets a second
         owner; refusing equality would make the founder the only person who
         could ever hold the role. The dangerous case — an `admin` minting
         another `admin` — is stopped by the owner-only check, not by rank. */
      expect(exceedsAuthority(['admin'], ['admin'])).toBe(false)
      expect(exceedsAuthority(['owner'], ['owner'])).toBe(false)
   })

   it('allows assigning a lower rank', () => {
      expect(exceedsAuthority(['support'], ['admin'])).toBe(false)
   })

   it('refuses reaching above the actor', () => {
      /* `support` (40) granting `owner` (100) is the escalation this guards. */
      expect(exceedsAuthority(['owner'], ['support'])).toBe(true)
   })

   it('treats an unknown role id as rank zero', () => {
      expect(exceedsAuthority(['mystery'], ['support'])).toBe(false)
      expect(exceedsAuthority(['owner'], ['mystery'])).toBe(true)
   })
})

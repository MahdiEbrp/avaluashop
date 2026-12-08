/**
 * The seam that decides whether a fake adapter may run.
 *
 * One function, and it is the only thing standing between a development
 * convenience and a production incident: a `Fake` payment adapter settles orders
 * without money moving, and a `Fake` SMS adapter makes a login code readable by
 * anyone who can open the notifications screen. So the tests below are less about
 * behaviour than about the refusal being unconditional.
 */
import {
   FakeProviderInProductionError,
   isFakeAllowed,
   settingFlag,
   settingText,
} from '@/lib/providers/mode'

describe('isFakeAllowed', () => {
   it('allows a fake outside production', () => {
      expect(() => isFakeAllowed('payment', 'Fake', 'development')).not.toThrow()
      expect(() => isFakeAllowed('payment', 'Fake', 'test')).not.toThrow()
      /* `NODE_ENV` is unset in some scripts; treating undefined as "not
         production" is deliberate — a missing env var must not make a fake
         *harder* to use, only production must. */
      expect(() => isFakeAllowed('payment', 'Fake')).not.toThrow()
   })

   it('allows a live adapter in production', () => {
      expect(() => isFakeAllowed('payment', 'Live', 'production')).not.toThrow()
   })

   it('refuses a fake in production, and names the provider', () => {
      /* The message is part of the contract: it lands in a log or an error page,
         and "a fake provider was selected" without saying which one sends the
         operator hunting through five config tables. */
      expect(() => isFakeAllowed('shipping:Post', 'Fake', 'production')).toThrow(
         'FAKE_PROVIDER_FORBIDDEN_IN_PRODUCTION:shipping:Post'
      )
      expect(() => isFakeAllowed('payment', 'Fake', 'production')).toThrow(
         'FAKE_PROVIDER_FORBIDDEN_IN_PRODUCTION:payment'
      )
   })

   it('throws a typed error, not a bare one', () => {
      /* Callers need to tell this apart from a database failure to decide whether
         a 503 is the right answer. */
      expect(() => isFakeAllowed('sms', 'Fake', 'production')).toThrow(
         FakeProviderInProductionError
      )
   })

   it('matches production exactly, as Node sets it', () => {
      /* Node always writes `production` lowercase, so an exact comparison is the
         honest one. `"Production"` is not a value the runtime produces, and
         accepting it would be catering to a hypothetical rather than to the
         environment — but it must not *throw* either, since a fake outside
         production is the normal case. */
      expect(() => isFakeAllowed('sms', 'Fake', 'Production')).not.toThrow()
   })
})

describe('settingFlag', () => {
   it('reads a boolean out of a settings object', () => {
      expect(settingFlag({ enabled: true }, 'enabled')).toBe(true)
      expect(settingFlag({ enabled: false }, 'enabled')).toBe(false)
   })

   it('coerces the representations a hand-written JSON column produces', () => {
      /* `settings` is free-form JSON: an operator who wrote `"true"` meant true,
         and a `1` in a flag position means on. The coercion is deliberate and
         narrow — a string is only true when it spells "true". */
      expect(settingFlag({ enabled: 'true' }, 'enabled', false)).toBe(true)
      expect(settingFlag({ enabled: 'TRUE' }, 'enabled', false)).toBe(true)
      expect(settingFlag({ enabled: 'false' }, 'enabled', true)).toBe(false)
      expect(settingFlag({ enabled: 1 }, 'enabled', false)).toBe(true)
      expect(settingFlag({ enabled: 0 }, 'enabled', true)).toBe(false)
   })

   it('falls back when the key is absent or the type is foreign', () => {
      expect(settingFlag({}, 'enabled', true)).toBe(true)
      expect(settingFlag({ enabled: null }, 'enabled', true)).toBe(true)
      expect(settingFlag({ enabled: {} }, 'enabled', false)).toBe(false)
   })

   it('survives a settings value that is not an object', () => {
      expect(settingFlag(null, 'enabled', true)).toBe(true)
      expect(settingFlag('nonsense', 'enabled', true)).toBe(true)
      expect(settingFlag([], 'enabled', true)).toBe(true)
   })
})

describe('settingText', () => {
   it('reads a string out of a settings object', () => {
      expect(settingText({ apiKey: 'abc' }, 'apiKey')).toBe('abc')
      /* Passed through as written, whitespace included: trimming belongs to the
         consumer, which knows whether the value is a key or a display name. */
      expect(settingText({ apiKey: '  ' }, 'apiKey')).toBe('  ')
   })

   it('falls back for non-string values and a missing key', () => {
      expect(settingText({ apiKey: 42 }, 'apiKey')).toBe('')
      expect(settingText({}, 'apiKey')).toBe('')
      expect(settingText({}, 'apiKey', 'default-key')).toBe('default-key')
   })

   it('survives a settings value that is not an object', () => {
      expect(settingText(null, 'apiKey')).toBe('')
      expect(settingText(12, 'apiKey')).toBe('')
      expect(settingText([], 'apiKey')).toBe('')
   })
})

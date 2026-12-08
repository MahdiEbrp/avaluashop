/**
 * The seam every outbound integration sits behind.
 *
 * The application had four hard-wired externals — TabaPay, sms.ir, SMTP, and a
 * carrier API that was never built — and each one was reachable only by calling
 * it. That is fine until the machine cannot reach it: a checkout cannot be
 * completed, a login code cannot be delivered, and a carrier method cannot be
 * priced, so there is no way to exercise the half of the application that runs
 * *after* the external answers.
 *
 * Each integration now has a small interface, a `Live` adapter that keeps the
 * existing behaviour, and a `Fake` adapter that answers locally. Which one runs
 * is a **stored row**, not an environment variable:
 *
 *   - `NODE_ENV` cannot express "this staging box uses fakes, that one does not"
 *     from the same build, and it makes the switch invisible to whoever is
 *     looking at the admin panel wondering why no SMS arrives;
 *   - a database row can be changed by an operator, shows up in an audit log,
 *     and is already how every other setting in this app is managed.
 *
 * The one rule that is not negotiable: a `Fake` adapter must never be selectable
 * in production. It settles payments without money and delivers messages into a
 * table. `assertFakeAllowed` is the single gate, and every resolver calls it.
 */
import type { ProviderMode } from '@/generated/prisma/enums'

// Re-exported so callers need one import for the type and its rules.
// eslint-disable-next-line unicorn/prefer-export-from -- the type is also used *in* this module, so a bare `export … from` would duplicate the import
export type { ProviderMode }


/**
 * Refuse a fake adapter in production.
 *
 * This is deliberately a runtime check rather than a type-level one: the mode
 * arrives from the database, so it is only known at runtime, and a build-time
 * assertion would be a comment. Throwing — not falling back to `Live` — is
 * correct: a misconfigured production box must fail loudly instead of silently
 * charging through a gateway nobody configured, or (worse) settling orders for
 * free.
 */
export class FakeProviderInProductionError extends Error {
   constructor(readonly provider: string) {
      super(`FAKE_PROVIDER_FORBIDDEN_IN_PRODUCTION:${provider}`)
      this.name = 'FakeProviderInProductionError'
   }
}

/**
 * @param provider what is being resolved, for the error text
 * @param mode the stored mode
 * @param nodeEnv tested explicitly so a test can drive both branches
 * @returns `true` when a fake may be used
 */
export function isFakeAllowed(
   provider: string,
   mode: ProviderMode,
   nodeEnv: string | undefined = process.env.NODE_ENV
) {
   if (mode !== 'Fake') return true
   if (nodeEnv === 'production') throw new FakeProviderInProductionError(provider)

   return true
}

/**
 * Read a boolean out of a free-form `Json` settings column.
 *
 * `settings` is `Json?` in the schema, so every read is `unknown` and every
 * consumer was writing its own `typeof value === 'object'` dance. Keeping it in
 * one place means an adapter cannot accidentally accept `"false"` (a truthy
 * string) as `true`.
 */
export function settingFlag(
   settings: unknown,
   key: string,
   fallback = false
): boolean {
   if (!settings || typeof settings !== 'object' || Array.isArray(settings))
      return fallback
   const value = (settings as Record<string, unknown>)[key]
   if (typeof value === 'boolean') return value
   if (typeof value === 'string') return value.toLowerCase() === 'true'
   if (typeof value === 'number') return value !== 0

   return fallback
}

/** Read a string out of a free-form `Json` settings column. */
export function settingText(
   settings: unknown,
   key: string,
   fallback = ''
): string {
   if (!settings || typeof settings !== 'object' || Array.isArray(settings))
      return fallback
   const value = (settings as Record<string, unknown>)[key]

   return typeof value === 'string' ? value : fallback
}

/**
 * Test-side assertions for values the DOM and array helpers legitimately
 * return as `null` / `undefined`.
 *
 * Under `strictNullChecks` every `screen.getAllByRole('button').at(-1)`,
 * `element.closest('form')` and `mock.calls.at(-1)` becomes `T | undefined`,
 * and a test that then clicks or reads it has nothing but a cast to offer.
 * These two helpers fail loudly at the assertion site instead: a test that
 * silently lost the element it meant to interact with would be a false pass,
 * so throwing here is the correct outcome.
 */

/** Asserts the value is present and returns it narrowed. */
export function present<T>(
   value: T | null | undefined,
   what = 'value'
): NonNullable<T> {
   if (value === null || value === undefined) {
      throw new Error(`expected ${what} to be present, got ${String(value)}`)
   }
   return value
}

/** `Array.prototype.at(-1)` that fails the test instead of returning `undefined`. */
export function last<T>(items: readonly T[], what = 'item'): T {
   return present(items.at(-1), `last ${what}`)
}

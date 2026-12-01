import { vi } from 'vitest'

/**
 * `next/server`'s `connection()` requires a live request scope, which a unit
 * test does not have. The double resolves immediately; the guard's behaviour
 * after it is what the tests assert.
 */
export const connection = vi.fn(() => Promise.resolve())

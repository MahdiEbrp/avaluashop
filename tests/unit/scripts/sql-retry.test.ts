/**
 * The retry policy behind `scripts/apply-sql.mjs`.
 *
 * These tests exist because the failure they describe is invisible locally: the
 * deploy that died did so on Neon's pooler, hours after the code merged, and
 * the only record was a `Connection terminated unexpectedly` line next to an
 * `Unhandled 'error' event`. Pinning three things keeps that from recurring
 * quietly — that a dropped socket is retried, that a bad statement is not, and
 * that a statement which keeps failing eventually gives up instead of hanging
 * the build.
 */
import { describe, expect, it, vi } from 'vitest'

import {
   MAX_ATTEMPTS,
   delayFor,
   isRecoverable,
   withRetry,
} from '../../../scripts/sql-retry.mjs'

const drop = () => new Error('Connection terminated unexpectedly')
const typo = () => new Error('syntax error at or near "CREAT"')

describe('isRecoverable', () => {
   it('treats a dropped pooler connection as recoverable', () => {
      expect(isRecoverable(drop())).toBe(true)
      expect(
         isRecoverable(new Error('Connection terminated due to connection timeout'))
      ).toBe(true)
   })

   it('treats socket-level codes as recoverable', () => {
      for (const code of ['ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND']) {
         expect(isRecoverable(Object.assign(new Error('boom'), { code }))).toBe(true)
      }
   })

   it('treats a SQL mistake as permanent', () => {
      expect(isRecoverable(typo())).toBe(false)
   })

   it('does not mistake a constraint violation for a network blip', () => {
      /* The messages a pooler produces mention connectivity; a duplicate key
         mentions the key. Retrying the second would just repeat the failure. */
      expect(
         isRecoverable(
            new Error(
               'duplicate key value violates unique constraint "Attribute_pkey"'
            )
         )
      ).toBe(false)
   })

   it('survives a thrown non-Error', () => {
      expect(isRecoverable('Connection terminated')).toBe(true)
      expect(isRecoverable(null)).toBe(false)
   })
})

describe('delayFor', () => {
   it('grows linearly and never returns zero', () => {
      expect(delayFor(1, 100)).toBe(100)
      expect(delayFor(2, 100)).toBe(200)
      expect(delayFor(0, 100)).toBe(100)
   })
})

describe('withRetry', () => {
   it('returns the first success without sleeping', async () => {
      const sleep = vi.fn(() => Promise.resolve())
      const result = await withRetry(() => Promise.resolve('ok'), { sleep })

      expect(result).toBe('ok')
      expect(sleep).not.toHaveBeenCalled()
   })

   it('retries a dropped connection and succeeds on the next attempt', async () => {
      let attempts = 0
      const sleep = vi.fn(() => Promise.resolve())
      const onRetry = vi.fn()

      const result = await withRetry(
         () => {
            attempts += 1
            return attempts === 1 ? Promise.reject(drop()) : Promise.resolve('applied')
         },
         { sleep, onRetry }
      )

      expect(result).toBe('applied')
      expect(attempts).toBe(2)
      expect(onRetry).toHaveBeenCalledTimes(1)
   })

   it('gives up after MAX_ATTEMPTS instead of hanging the build', async () => {
      const sleep = vi.fn(() => Promise.resolve())
      let attempts = 0

      await expect(
         withRetry(
            () => {
               attempts += 1
               return Promise.reject(drop())
            },
            { sleep }
         )
      ).rejects.toThrow(/terminated/)

      expect(attempts).toBe(MAX_ATTEMPTS)
   })

   it('does not retry a permanent failure', async () => {
      const sleep = vi.fn(() => Promise.resolve())
      const onRetry = vi.fn()
      let attempts = 0

      await expect(
         withRetry(
            () => {
               attempts += 1
               return Promise.reject(typo())
            },
            { sleep, onRetry }
         )
      ).rejects.toThrow(/syntax error/)

      expect(attempts).toBe(1)
      expect(sleep).not.toHaveBeenCalled()
      expect(onRetry).not.toHaveBeenCalled()
   })
})

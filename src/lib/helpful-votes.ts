'use client'

/**
 * Client-side "این نظر مفید بود" store.
 *
 * There is deliberately no server counter yet: inflating other buyers' votes
 * with a client-visible aggregate would be inventing social proof. The vote
 * is real, per-browser, and persisted — it just does not pretend to be a
 * global tally.
 */

const STORAGE_KEY = 'avalunashop:helpful-reviews'
const MAX_TRACKED = 500

function readSet(): Set<string> {
   try {
      const raw = globalThis.localStorage?.getItem(STORAGE_KEY)
      if (!raw) return new Set()
      const parsed: unknown = JSON.parse(raw)
      if (!Array.isArray(parsed)) return new Set()

      return new Set(
         parsed.filter((entry): entry is string => typeof entry === 'string')
      )
   } catch {
      /* Corrupted or unavailable storage simply means "no votes yet". */
      return new Set()
   }
}

function writeSet(ids: Set<string>): void {
   try {
      const list = [...ids].slice(-MAX_TRACKED)
      globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(list))
   } catch {
      /* Quota/privacy mode — votes just do not persist. */
   }
}

export function getHelpfulVotes(): string[] {
   return [...readSet()]
}

export function hasHelpfulVote(reviewId: string): boolean {
   return readSet().has(reviewId)
}

/** Toggle the vote; returns the new state (`true` = voted). */
export function toggleHelpfulVote(reviewId: string): boolean {
   const ids = readSet()
   if (ids.has(reviewId)) {
      ids.delete(reviewId)
      writeSet(ids)
      return false
   }
   ids.add(reviewId)
   writeSet(ids)
   return true
}

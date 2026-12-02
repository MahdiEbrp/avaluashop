'use client'

import { getHelpfulVotes, toggleHelpfulVote } from '@/lib/helpful-votes'
import { useCallback, useEffect, useState } from 'react'

/** React binding around the localStorage helpful-vote store. */
export function useHelpfulVotes() {
   const [voted, setVoted] = useState<ReadonlySet<string>>(new Set())

   useEffect(() => {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate the set once on mount
      setVoted(new Set(getHelpfulVotes()))
   }, [])

   const toggle = useCallback((reviewId: string) => {
      const next = toggleHelpfulVote(reviewId)
      setVoted((current) => {
         const updated = new Set(current)
         if (next) updated.add(reviewId)
         else updated.delete(reviewId)
         return updated
      })
   }, [])

   return { voted, toggle }
}

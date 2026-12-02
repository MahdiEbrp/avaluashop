'use client'

import { cn } from '@/lib/utils'
import { useAuthenticated } from '@/hooks/useAuthentication'
import { ChevronRightIcon, HeartIcon, Share2Icon } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'

/**
 * Mobile-only PDP top bar: back / share / wishlist. Self-contained island —
 * it owns its wishlist state (GET on mount, toggle on tap) instead of trying
 * to sync with the card-level hearts.
 */
export function MobileProductTopBar({
   title,
   productId,
   shareLabel,
   backLabel,
   wishlistLabel,
   removeWishlistLabel,
   className,
}: Readonly<{
   title: string
   productId: string
   shareLabel: string
   backLabel: string
   wishlistLabel: string
   removeWishlistLabel: string
   className?: string
}>) {
   const router = useRouter()
   const { authenticated } = useAuthenticated()
   const [shareState, setShareState] = useState<'idle' | 'done'>('idle')
   const [wishlisted, setWishlisted] = useState(false)

   useEffect(() => {
      if (!authenticated) return
      const controller = new AbortController()
      fetch('/api/wishlist', { cache: 'no-store', signal: controller.signal })
         .then((response) => (response.ok ? response.json() : []))
         .then((list: unknown) => {
            if (Array.isArray(list)) {
               setWishlisted(
                  list.some(
                     (entry) =>
                        entry !== null &&
                        typeof entry === 'object' &&
                        (entry as { id?: string }).id === productId
                  )
               )
            }
         })
         .catch(() => {
            /* A failed read just leaves the heart unfilled. */
         })
      return () => {
         controller.abort()
      }
   }, [authenticated, productId])

   async function toggleWishlist() {
      if (!authenticated) {
         router.push('/login')
         return
      }
      const next = !wishlisted
      setWishlisted(next)
      try {
         const response = await fetch('/api/wishlist', {
            method: next ? 'POST' : 'DELETE',
            body: JSON.stringify({ productId, connect: next }),
            headers: { 'Content-Type': 'application/json' },
            cache: 'no-store',
         })
         if (!response.ok) setWishlisted(!next)
      } catch {
         setWishlisted(!next)
      }
   }

   async function share() {
      const url = globalThis.location?.href ?? ''
      try {
         if (typeof navigator !== 'undefined' && navigator.share) {
            await navigator.share({ title, url })
            return
         }
         await navigator.clipboard?.writeText(url)
         setShareState('done')
         globalThis.setTimeout(() => {
            setShareState('idle')
         }, 2000)
      } catch {
         /* User dismissed the share sheet — nothing to report. */
      }
   }

   return (
      <div
         className={cn(
            'fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between gap-2 border-b border-border bg-background/95 px-2 backdrop-blur lg:hidden',
            className
         )}
      >
         <button
            type="button"
            aria-label={backLabel}
            onClick={() => {
               router.back()
            }}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-foreground transition-colors hover:bg-secondary"
         >
            <ChevronRightIcon className="h-6 w-6" aria-hidden="true" />
         </button>
         <span className="min-w-0 flex-1 truncate text-center text-xs font-medium text-foreground">
            {shareState === 'done' ? 'پیوند کپی شد' : title}
         </span>
         <div className="flex items-center">
            <button
               type="button"
               aria-label={shareLabel}
               onClick={() => void share()}
               className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-foreground transition-colors hover:bg-secondary"
            >
               <Share2Icon className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
               type="button"
               aria-pressed={wishlisted}
               aria-label={wishlisted ? removeWishlistLabel : wishlistLabel}
               onClick={() => void toggleWishlist()}
               className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-foreground transition-colors hover:bg-secondary"
            >
               <HeartIcon
                  aria-hidden="true"
                  className={cn(
                     'h-5 w-5',
                     wishlisted && 'fill-digikala text-digikala'
                  )}
               />
            </button>
         </div>
      </div>
   )
}

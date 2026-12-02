'use client'

import { cn, isVariableValid } from '@/lib/utils'
import { useAuthenticated } from '@/hooks/useAuthentication'
import { HeartIcon, Loader2Icon } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'

/**
 * Heart toggle overlaid on product-card imagery. Guests are sent to /login
 * (the wishlist API is authenticated); members get optimistic toggling backed
 * by the server response.
 */
export function WishlistHeart({
   productId,
   className,
}: Readonly<{
   productId: string
   className?: string
}>) {
   const t = useTranslations('productDetail')
   const router = useRouter()
   const { authenticated } = useAuthenticated()
   const [active, setActive] = useState(false)
   /* Guests never fetch, so they are never loading: derive it instead of
      clearing a flag inside an effect. */
   const [fetchState, setFetchState] = useState<'loading' | 'done'>('loading')
   const loading = authenticated && fetchState === 'loading'

   useEffect(() => {
      if (!authenticated) return

      const controller = new AbortController()
      fetch('/api/wishlist', { cache: 'no-store', signal: controller.signal })
         .then((response) => (response.ok ? response.json() : []))
         .then((list: unknown) => {
            if (Array.isArray(list)) {
               setActive(
                  list.some(
                     (entry) =>
                        isVariableValid(entry) &&
                        (entry as { id?: string }).id === productId
                  )
               )
            }
            setFetchState('done')
         })
         .catch(() => {
            setFetchState('done')
         })

      return () => {
         controller.abort()
      }
   }, [authenticated, productId])

   async function toggle() {
      if (!authenticated) {
         router.push('/login')
         return
      }
      const next = !active
      setActive(next)
      try {
         const response = await fetch('/api/wishlist', {
            method: next ? 'POST' : 'DELETE',
            body: JSON.stringify({ productId, connect: next }),
            headers: { 'Content-Type': 'application/json' },
            cache: 'no-store',
         })
         if (!response.ok) setActive(!next)
      } catch {
         setActive(!next)
      }
   }

   return (
      <button
         type="button"
         aria-pressed={active}
         aria-label={
            active ? t('removeFromWishlist') : t('addToWishlist')
         }
         disabled={loading}
         onClick={() => void toggle()}
         className={cn(
            'inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border/60 bg-card/90 text-foreground shadow-sm backdrop-blur transition hover:scale-105 hover:border-digikala hover:text-digikala disabled:opacity-60',
            className
         )}
      >
         {loading ? (
            <Loader2Icon className="h-4 w-4 animate-spin" aria-hidden="true" />
         ) : (
            <HeartIcon
               aria-hidden="true"
               className={cn(
                  'h-4 w-4',
                  active && 'fill-digikala text-digikala'
               )}
            />
         )}
      </button>
   )
}

'use client'

import { createContext, useContext, useMemo, useState } from 'react'
import type { ReactNode } from 'react'

/**
 * The variant a shopper has picked on the product page.
 *
 * The gallery and the variant picker are siblings in the server-rendered
 * layout: the picker owns the selection state, the gallery owns the images.
 * Neither can see the other, and they must agree — picking «مشکی» has to move
 * the gallery to the black photo, or the shopper is looking at a picture of a
 * product they are not buying.
 *
 * A context is the smallest thing that lets both read one value without
 * turning the whole page into a client component.
 */

interface VariantImageContextValue {
   /** Image of the picked variant, or null while the choice is incomplete. */
   image: string | null
   setImage: (image: string | null) => void
}

const VariantImageContext = createContext<VariantImageContextValue | null>(null)

/* A single frozen fallback rather than a fresh object per render: without a
   provider the value never changes, so identity churn would only cause work. */
const EMPTY: VariantImageContextValue = {
   image: null,
   /* Nothing to update: the gallery is showing the product's own images and
      there is no selection to mirror. */
   setImage: () => {
      /* intentionally empty */
   },
}

export function VariantImageProvider({
   children,
}: Readonly<{ children: ReactNode }>) {
   const [image, setImage] = useState<string | null>(null)
   const value = useMemo(() => ({ image, setImage }), [image])

   return (
      <VariantImageContext.Provider value={value}>
         {children}
      </VariantImageContext.Provider>
   )
}

/**
 * The picked variant's image.
 *
 * Returns `null` context-safe: a page without variants renders the same
 * components without a provider, and they simply never switch.
 */
export function useVariantImage(): VariantImageContextValue {
   const value = useContext(VariantImageContext)
   return value ?? EMPTY
}

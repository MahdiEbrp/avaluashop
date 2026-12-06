'use client'

import type { NumericFacet } from '@/lib/product-filters'
import { setNumericBound } from '@/lib/product-filters'
import { cn } from '@/lib/utils'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'

type DraftByKey = Record<string, { min: string; max: string }>

/**
 * Range controls for NUMBER attributes (حافظه, وزن, …).
 *
 * Unlike the chip facets these need typing, so they cannot be plain links: two
 * inputs per attribute and one submit that rewrites `min_<key>` / `max_<key>`.
 * A bound left empty clears that side, which is how a range is reset — there
 * is no separate «حذف» per attribute, the section's clear link handles all of
 * them at once.
 *
 * The bounds are printed above the inputs so a user never types a value the
 * catalogue cannot contain, and the selection is clamped into them server-side.
 */
export function NumericFacets({
   facets,
   labels,
}: Readonly<{
   facets: NumericFacet[]
   labels: { min: string; max: string; apply: string; unitHint: string }
}>) {
   const router = useRouter()
   const pathname = usePathname()
   const searchParams = useSearchParams()
   /* Every facet gets an entry up front, so the lookups below never miss and
      the component needs no fallback branch that no test could ever reach. */
   const [draft, setDraft] = useState<DraftByKey>(() =>
      Object.fromEntries(
         facets.map((facet) => [
            facet.key,
            {
               min:
                  facet.selected.min === undefined
                     ? ''
                     : String(facet.selected.min),
               max:
                  facet.selected.max === undefined
                     ? ''
                     : String(facet.selected.max),
            },
         ])
      )
   )

   if (facets.length === 0) return null

   const applyOne = (facet: NumericFacet) => {
      const value = draft[facet.key]
      const withMin = setNumericBound(
         searchParams.toString(),
         'min',
         facet.key,
         value.min
      )
      /* Both bounds are written from the same snapshot, so the second call
         reads the string the first one produced rather than the original. */
      const next = setNumericBound(withMin, 'max', facet.key, value.max)
      router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false })
   }

   return (
      <div className="flex flex-wrap items-end gap-4">
         {facets.map((facet) => {
            const value = draft[facet.key]
            const unitSuffix = facet.unit ? ` ${facet.unit}` : ''
            return (
               <form
                  key={facet.definitionId}
                  className="flex flex-wrap items-end gap-2"
                  onSubmit={(event) => {
                     event.preventDefault()
                     applyOne(facet)
                  }}
               >
                  <div className="flex flex-col gap-1">
                     <span className="text-sm font-medium">
                        {facet.name}
                        {facet.unit ? (
                           <span className="ms-1 text-xs font-normal text-muted-foreground">
                              ({facet.unit})
                           </span>
                        ) : null}
                     </span>
                     <div className="flex items-center gap-1">
                        <label className="sr-only" htmlFor={`min-${facet.key}`}>
                           {labels.min}
                        </label>
                        <input
                           id={`min-${facet.key}`}
                           inputMode="decimal"
                           dir="ltr"
                           className="h-9 w-24 rounded-md border border-border bg-background px-2 text-sm"
                           placeholder={String(facet.bounds.min)}
                           aria-describedby={`bounds-${facet.key}`}
                           aria-label={`${labels.min} ${facet.name}`}
                           value={value.min}
                           onChange={(event) => {
                              const next = event.target.value
                              setDraft((current) => ({
                                 ...current,
                                 [facet.key]: { ...value, min: next },
                              }))
                           }}
                        />
                        <span
                           aria-hidden="true"
                           className="text-muted-foreground"
                        >
                           –
                        </span>
                        <label className="sr-only" htmlFor={`max-${facet.key}`}>
                           {labels.max}
                        </label>
                        <input
                           id={`max-${facet.key}`}
                           inputMode="decimal"
                           dir="ltr"
                           className="h-9 w-24 rounded-md border border-border bg-background px-2 text-sm"
                           placeholder={String(facet.bounds.max)}
                           aria-describedby={`bounds-${facet.key}`}
                           aria-label={`${labels.max} ${facet.name}`}
                           value={value.max}
                           onChange={(event) => {
                              const next = event.target.value
                              setDraft((current) => ({
                                 ...current,
                                 [facet.key]: { ...value, max: next },
                              }))
                           }}
                        />
                     </div>
                     <span
                        id={`bounds-${facet.key}`}
                        className="text-xs text-muted-foreground"
                     >
                        {`${facet.bounds.min.toLocaleString('fa-IR')} – ` +
                           `${facet.bounds.max.toLocaleString('fa-IR')}${unitSuffix}`}
                     </span>
                  </div>
                  <button
                     type="submit"
                     className={cn(
                        'h-9 rounded-md border border-border bg-background px-3 text-sm',
                        'transition-colors hover:bg-muted'
                     )}
                  >
                     {labels.apply}
                  </button>
               </form>
            )
         })}
      </div>
   )
}

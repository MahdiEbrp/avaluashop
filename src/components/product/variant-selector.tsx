'use client'

import { cn } from '@/lib/utils'
import type { VariantOption, VariantSelection } from '@/types/product'
import { CheckIcon } from 'lucide-react'
import type { CSSProperties } from 'react'

/**
 * Controlled variant picker (رنگ/سایز/…). Rendered only when a product
 * actually carries variants — this shop has none today, so nothing renders.
 * Color swatches are buttons with aria-pressed; text values are a radiogroup
 * with arrow-key navigation. Unavailable values stay visible but inert.
 */
export function VariantSelector({
   options,
   value,
   onChange,
   className,
}: Readonly<{
   options: VariantOption[]
   value: VariantSelection
   onChange: (next: VariantSelection) => void
   className?: string
}>) {
   if (options.length === 0) return null

   return (
      <div className={cn('flex flex-col gap-4', className)}>
         {options.map((option) => {
            const selected = value[option.id]
            const selectedLabel = option.values.find(
               (entry) => entry.id === selected
            )?.label
            const isColor = option.values.some((entry) => entry.hex)

            return (
               <fieldset
                  key={option.id}
                  role={isColor ? undefined : 'radiogroup'}
                  aria-label={option.label}
                  className="flex flex-col gap-2"
               >
                  <legend className="text-xs font-medium text-muted-foreground">
                     {option.label}
                     {selectedLabel ? (
                        <span className="ms-1 font-bold text-foreground">
                           {selectedLabel}
                        </span>
                     ) : null}
                  </legend>
                  <div
                     role="presentation"
                     className="flex flex-wrap items-center gap-2"
                     onKeyDown={(event) => {
                        if (isColor) return
                        const available = option.values.filter(
                           (entry) => entry.available
                        )
                        if (available.length === 0) return
                        const currentIndex = available.findIndex(
                           (entry) => entry.id === selected
                        )
                        let nextIndex: number | null = null
                        if (event.key === 'ArrowLeft') {
                           nextIndex =
                              (currentIndex - 1 + available.length) %
                              available.length
                        } else if (event.key === 'ArrowRight') {
                           nextIndex = (currentIndex + 1) % available.length
                        }
                        if (nextIndex === null) return
                        event.preventDefault()
                        onChange({
                           ...value,
                           [option.id]: available[nextIndex].id,
                        })
                     }}
                  >
                     {option.values.map((entry) => {
                        const isSelected = entry.id === selected
                        const common = cn(
                           'transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                           !entry.available && 'cursor-not-allowed opacity-40'
                        )

                        if (isColor) {
                           return (
                              <button
                                 key={entry.id}
                                 type="button"
                                 role="radio"
                                 aria-checked={isSelected}
                                 aria-label={entry.label}
                                 aria-disabled={!entry.available}
                                 title={entry.label}
                                 disabled={!entry.available}
                                 onClick={() => {
                                    onChange({ ...value, [option.id]: entry.id })
                                 }}
                                 className={cn(
                                    common,
                                    'relative flex h-9 w-9 items-center justify-center rounded-full bg-(--swatch) ring-1 ring-inset ring-black/10',
                                    isSelected &&
                                       'ring-2 ring-digikala ring-offset-2 ring-offset-card'
                                 )}
                                 style={{ '--swatch': entry.hex } as CSSProperties}
                              >
                                 {isSelected ? (
                                    <CheckIcon
                                       aria-hidden="true"
                                       className="h-4 w-4 text-white drop-shadow"
                                    />
                                 ) : null}
                              </button>
                           )
                        }

                        return (
                           <button
                              key={entry.id}
                              type="button"
                              role="radio"
                              aria-checked={isSelected}
                              aria-disabled={!entry.available}
                              disabled={!entry.available}
                              onClick={() => {
                                 onChange({ ...value, [option.id]: entry.id })
                              }}
                              className={cn(
                                 common,
                                 'inline-flex h-9 min-w-11 items-center justify-center rounded-lg border px-3 text-xs font-medium',
                                 entry.available
                                    ? 'border-border bg-card text-foreground hover:border-digikala hover:text-digikala'
                                    : 'border-border bg-secondary text-muted-foreground line-through',
                                 isSelected &&
                                    'border-digikala bg-digikala-soft text-digikala ring-1 ring-digikala'
                              )}
                           >
                              {entry.label}
                           </button>
                        )
                     })}
                  </div>
               </fieldset>
            )
         })}
      </div>
   )
}

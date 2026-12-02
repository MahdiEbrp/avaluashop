'use client'

import { cn } from '@/lib/utils'
import { MinusIcon, PlusIcon } from 'lucide-react'

const faNumber = new Intl.NumberFormat('fa-IR', { useGrouping: false })

/**
 * − ۱ + stepper used by the buy box and cart lines. Fully controlled; the
 * parent owns the quantity. Keyboard-focusable native buttons with disabled
 * states at the bounds.
 */
export function QuantityStepper({
   quantity,
   onChange,
   min = 1,
   max = 99,
   disabled = false,
   decreaseLabel,
   increaseLabel,
   className,
}: Readonly<{
   quantity: number
   onChange: (next: number) => void
   min?: number
   max?: number
   disabled?: boolean
   decreaseLabel?: string
   increaseLabel?: string
   className?: string
}>) {
   const safeMin = Math.max(0, min)
   const safeMax = Math.max(safeMin, max)
   const value = Math.min(safeMax, Math.max(safeMin, Math.floor(quantity) || safeMin))
   const atMin = value <= safeMin
   const atMax = value >= safeMax

   return (
      <div
         role="group"
         aria-label="quantity"
         className={cn(
            'inline-flex h-10 items-center overflow-hidden rounded-lg border border-digikala',
            disabled && 'opacity-60',
            className
         )}
      >
         <button
            type="button"
            disabled={disabled || atMin}
            aria-label={decreaseLabel ?? 'کاهش تعداد'}
            onClick={() => {
               onChange(value - 1)
            }}
            className="inline-flex h-full w-10 items-center justify-center text-digikala transition-colors hover:bg-digikala-soft disabled:cursor-not-allowed disabled:text-muted-foreground"
         >
            <MinusIcon className="h-4 w-4" aria-hidden="true" />
         </button>
         <output
            aria-live="polite"
            className="inline-flex h-full w-12 items-center justify-center border-x border-digikala/20 text-base font-bold tabular-nums text-digikala"
         >
            {faNumber.format(value)}
         </output>
         <button
            type="button"
            disabled={disabled || atMax}
            aria-label={increaseLabel ?? 'افزایش تعداد'}
            onClick={() => {
               onChange(value + 1)
            }}
            className="inline-flex h-full w-10 items-center justify-center text-digikala transition-colors hover:bg-digikala-soft disabled:cursor-not-allowed disabled:text-muted-foreground"
         >
            <PlusIcon className="h-4 w-4" aria-hidden="true" />
         </button>
      </div>
   )
}

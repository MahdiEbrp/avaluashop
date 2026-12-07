'use client'

import { cn } from '@/lib/utils'
import { CheckIcon, CircleAlertIcon } from 'lucide-react'
import * as React from 'react'

/** The three states a step can be in, plus the two the user cannot reach yet. */
export type StepState = 'complete' | 'current' | 'error' | 'todo' | 'locked'

export interface StepperStep {
   id: string
   label: string
}

export interface WizardStepperProps {
   steps: readonly StepperStep[]
   /** Index of the step on screen. */
   current: number
   /** Which of the earlier steps still have an error, by step id. */
   errors?: Record<string, boolean>
   /**
    * Called when a step is clicked. The caller decides whether the jump is
    * allowed — the stepper only refuses to *look* clickable when it is not.
    */
   onSelect: (index: number) => void
   /** Ids reachable right now: everything at or before the furthest step visited. */
   reachable: (index: number) => boolean
   label: string
   className?: string
}

/**
 * The wizard's progress rail.
 *
 * It used to let you click any pill at any time, which meant you could jump to
 * «بازبینی» on an empty form and only find out what was missing when publishing
 * failed. Forward jumps are now gated on the steps before them validating;
 * backward jumps are always free, because going back to check something is the
 * whole reason a stepper exists.
 *
 * It sticks to the top of the scroll container, so on a phone — where the form
 * is taller than the screen and the stepper would otherwise scroll away — you
 * can still tell where you are.
 */
export function WizardStepper({
   steps,
   current,
   errors = {},
   onSelect,
   reachable,
   label,
   className,
}: Readonly<WizardStepperProps>) {
   const listRef = React.useRef<HTMLOListElement>(null)

   /* Keep the active pill in view when the list scrolls horizontally on a
      narrow screen. `scrollIntoView` would also yank the page vertically, and
      a smooth scroll here fights the `prefers-reduced-motion` rule, so this
      assigns `scrollLeft` directly. */
   React.useEffect(() => {
      const list = listRef.current
      const active = list?.children[current] as HTMLElement | undefined
      if (!list || !active) return

      list.scrollLeft =
         active.offsetLeft - list.offsetWidth / 2 + active.offsetWidth / 2
   }, [current])

   return (
      <nav
         aria-label={label}
         className={cn(
            /* `top-0`, not the old `top-14`: the shell's `<main>` is now the
               scroll container, so its top edge already sits below the 56px
               topbar. The negative inline margins still bleed the bar to the
               full width of that container, canceling the gutter `main` adds. */
            'bg-background/85 sticky top-0 z-20 -mx-4 border-b border-border px-4 py-2.5 backdrop-blur-xl sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8',
            className
         )}
      >
         <ol
            ref={listRef}
            className="scrollbar-none flex items-center gap-1 overflow-x-auto"
         >
            {steps.map((step, index) => {
               const state = stateOf(index, current, errors[step.id] === true)
               const canJump = reachable(index)

               return (
                  <li key={step.id} className="flex shrink-0 items-center gap-1">
                     {index > 0 ? (
                        <span
                           aria-hidden
                           className={cn(
                              'mx-0.5 h-px w-4 sm:w-6',
                              state === 'todo' || state === 'locked'
                                 ? 'bg-border'
                                 : 'bg-foreground/20'
                           )}
                        />
                     ) : null}
                     <button
                        type="button"
                        aria-current={state === 'current' ? 'step' : undefined}
                        aria-disabled={canJump ? undefined : true}
                        disabled={!canJump}
                        onClick={() => {
                           onSelect(index)
                        }}
                        className={cn(
                           'group flex items-center gap-1.5 rounded-sm px-1.5 py-1 text-xs transition-colors sm:px-2',
                           canJump
                              ? 'hover:bg-secondary'
                              : 'cursor-not-allowed',
                           state === 'current' && 'bg-secondary font-semibold',
                           state === 'error' && 'text-destructive',
                           state === 'todo' || state === 'locked'
                              ? 'text-muted-foreground'
                              : 'text-foreground'
                        )}
                     >
                        <StepGlyph index={index} state={state} />
                        <span className="whitespace-nowrap">{step.label}</span>
                     </button>
                  </li>
               )
            })}
         </ol>
      </nav>
   )
}

function stateOf(
   index: number,
   current: number,
   hasError: boolean
): StepState {
   if (index === current) return 'current'
   if (hasError) return 'error'
   if (index < current) return 'complete'
   return 'todo'
}

/** The number, or a check once done, or a warning when it blocks. */
function StepGlyph({
   index,
   state,
}: Readonly<{ index: number; state: StepState }>) {
   if (state === 'error') {
      return (
         <CircleAlertIcon
            className="text-destructive size-3.5 shrink-0"
            aria-hidden
         />
      )
   }

   if (state === 'complete') {
      return (
         <span className="bg-primary text-primary-foreground grid size-5 shrink-0 place-items-center rounded-full">
            <CheckIcon className="size-3" aria-hidden />
         </span>
      )
   }

   return (
      <span
         aria-hidden
         className={cn(
            'grid size-5 shrink-0 place-items-center rounded-full text-xs tabular-nums',
            state === 'current'
               ? 'bg-primary text-primary-foreground'
               : 'bg-secondary text-muted-foreground'
         )}
      >
         {index + 1}
      </span>
   )
}

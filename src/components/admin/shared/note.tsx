import { cn } from '@/lib/utils'
import * as React from 'react'

/**
 * An informational note inside an admin form or page.
 *
 * These notices were six copies of one class string, and the string was wrong
 * in the dark theme in two ways that only showed up on screen:
 *
 *   1. `dark:border-chart-5/40` — the light theme uses `chart-5/60`, and
 *      dropping the alpha to 40% over a near-black panel put the border at
 *      2.56:1 against its own background. The UI floor for a visible edge is
 *      3:1, so on a dark screen the note had no border at all.
 *
 *      Fixing it turned out to need more than raising the alpha. `chart-5` is a
 *      *chart* colour, and alpha blending it toward a near-white light panel
 *      only ever reaches 2.91:1 — the border was failing in the light theme too,
 *      at 1.59:1, and nobody had noticed because a faint border on white reads
 *      as a design choice. The note now uses `--tone-warning-text`, the dark
 *      step of the caution hue that the tone tokens already define for text:
 *      4.27:1 on the light surface and 7.94:1 on the dark one, at 80% alpha.
 *
 *   2. `dark:text-secondary` — `secondary` is a *surface* token
 *      (`hsl(222 20% 14%)` in dark). As text on the note's background it
 *      measured 1.17:1, i.e. invisible. It is replaced by the paired
 *      `secondary-foreground` (15.68:1), which is what the light branch was
 *      already using.
 *
 * The rule this encodes: a colour token is either meant to be a surface or to be
 * text, and the two are not interchangeable. `tests/unit/ui/theme-contrast.test.tsx`
 * checks the whole palette for the same mistake rather than just this note.
 */
export function AdminNote({
   children,
   className,
   ...props
}: Readonly<React.ComponentProps<'p'>>) {
   return (
      <p
         role="note"
         className={cn(
            'rounded-lg border border-tone-warning-text/80 bg-secondary/40 p-3 text-sm leading-7 text-secondary-foreground',
            /* Dark keeps the same two tokens: the tone pair and the surface are
               already theme-aware, so there is nothing left to override. */
            'dark:bg-brand-ink/30',
            className
         )}
         {...props}
      >
         {children}
      </p>
   )
}

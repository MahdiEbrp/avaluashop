'use client'

import { cn } from '@/lib/utils'
import { type VariantProps, cva } from 'class-variance-authority'
import * as React from 'react'

/**
 * A static badge. It is not a control: no hover, no focus, no pointer. Making
 * a badge look pressable when nothing happens is worse than leaving it flat.
 * If a badge needs to be clickable, use the `interactive` variant, which is a
 * `button` and carries its own focus ring.
 *
 * Every tone is "soft": a 10–12% wash of its own hue with the text in a darker
 * step of that same hue, plus a 6px dot. A solid badge (`bg-success` with
 * white text) sat near 3.4:1 and read as a button.
 */
const badgeVariants = cva(
   'inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-2xs font-medium whitespace-nowrap',
   {
      variants: {
         tone: {
            neutral: 'border-transparent bg-secondary text-secondary-foreground',
            success:
               'border-transparent bg-tone-success/12 text-tone-success-text',
            warning:
               'border-transparent bg-tone-warning/12 text-tone-warning-text',
            danger:
               'border-transparent bg-tone-danger/12 text-tone-danger-text',
            info: 'border-transparent bg-tone-info/12 text-tone-info-text',
            brand:
               'border-transparent bg-brand/10 text-brand-foreground',
            outline: 'border-border bg-transparent text-foreground',
         },
      },
      defaultVariants: {
         tone: 'neutral',
      },
   }
)

type Tone = NonNullable<VariantProps<typeof badgeVariants>['tone']>

const DOT_TONE: Record<Tone, string> = {
   neutral: 'bg-muted-foreground/60',
   success: 'bg-tone-success',
   warning: 'bg-tone-warning',
   danger: 'bg-tone-danger',
   info: 'bg-tone-info',
   brand: 'bg-brand',
   outline: 'bg-muted-foreground/60',
}

export interface BadgeProps
   extends
      Omit<React.HTMLAttributes<HTMLSpanElement>, 'color'>,
      VariantProps<typeof badgeVariants> {
   /** Accepted for backwards compatibility with the previous API. */
   variant?: Tone
   /** Hides the leading dot. The dot is on by default. */
   dot?: boolean
   /** Renders a `<button>` instead of a `<span>`. Only for clickable chips. */
   interactive?: boolean
}

function BadgeContent({
   children,
   dot = true,
   tone,
}: Readonly<{ children?: React.ReactNode; dot?: boolean; tone: Tone }>) {
   return (
      <>
         {dot ? (
            <span
               aria-hidden
               className={cn('size-1.5 shrink-0 rounded-full', DOT_TONE[tone])}
            />
         ) : null}
         {children}
      </>
   )
}

export function Badge({
   className,
   tone,
   variant,
   dot = true,
   interactive,
   children,
   ...props
}: Readonly<BadgeProps>) {
   const resolved = tone ?? variant ?? 'neutral'
   const classes = cn(badgeVariants({ tone: resolved }), className)

   /* Only a badge that actually does something is a button. A static one stays
      a `<span>`: it has no hover, no focus and no pointer, because a chip that
      lights up under the cursor is a promise that a click will do something. */
   if (interactive) {
      /* `props` is typed for a span; the interactive branch is the only place
         it lands on a button, and both share the same DOM attribute surface. */
      const buttonProps =
         props as unknown as React.ButtonHTMLAttributes<HTMLButtonElement>
      return (
         <button
            type="button"
            className={cn(
               classes,
               'hover:brightness-95 focus-visible:outline-none'
            )}
            {...buttonProps}
         >
            <BadgeContent dot={dot} tone={resolved}>
               {children}
            </BadgeContent>
         </button>
      )
   }

   return (
      <span className={classes} {...props}>
         <BadgeContent dot={dot} tone={resolved}>
            {children}
         </BadgeContent>
      </span>
   )
}

export { badgeVariants }
export type { Tone as BadgeTone }

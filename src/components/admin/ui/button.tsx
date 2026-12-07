'use client'

import { cn } from '@/lib/utils'
import { Slot } from '@radix-ui/react-slot'
import { type VariantProps, cva } from 'class-variance-authority'
import { Loader2 } from 'lucide-react'
import * as React from 'react'

/**
 * Three heights, one scale. `sm` 36px, default 40px, `lg` 48px — every control
 * that shares a row picks the same step, so a search field and the button
 * beside it line up instead of sitting 2px apart.
 */
export const CONTROL_HEIGHT = {
   sm: 'h-9',
   default: 'h-10',
   lg: 'h-12',
   icon: 'h-10 w-10',
} as const

const buttonVariants = cva(
   'inline-flex items-center justify-center gap-2 rounded-sm text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0',
   {
      variants: {
         variant: {
            /* Near-black, not pink. Pink is an accent, and the primary action
               should read as the primary action without borrowing the brand
               colour. */
            default:
               'bg-primary text-primary-foreground hover:bg-primary/90 active:bg-primary',
            destructive:
               'bg-destructive text-destructive-foreground hover:bg-destructive/90',
            outline:
               'border border-input bg-card text-foreground hover:bg-secondary hover:text-secondary-foreground',
            secondary:
               'bg-secondary text-secondary-foreground hover:bg-secondary/70',
            ghost: 'text-foreground hover:bg-secondary hover:text-secondary-foreground',
            link: 'text-foreground underline-offset-4 hover:underline',
            brand: 'bg-brand text-white hover:bg-brand/90',
         },
         size: {
            default: `${CONTROL_HEIGHT.default} px-4 py-2`,
            sm: `${CONTROL_HEIGHT.sm} px-3`,
            lg: `${CONTROL_HEIGHT.lg} px-6 text-base`,
            icon: `${CONTROL_HEIGHT.icon} p-0`,
            'icon-sm': 'h-9 w-9 p-0',
         },
      },
      defaultVariants: {
         variant: 'default',
         size: 'default',
      },
   }
)

export interface ButtonProps
   extends
      React.ButtonHTMLAttributes<HTMLButtonElement>,
      VariantProps<typeof buttonVariants> {
   asChild?: boolean
   /**
    * Renders a spinner at the leading edge and `${loadingLabel}` instead of the
    * children. The width is held by the browser's existing layout because the
    * label is passed explicitly — see the call sites, which pass the same
    * string they would have rendered.
    */
   loading?: boolean
   loadingLabel?: string
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
   (
      {
         className,
         variant,
         size,
         asChild = false,
         loading = false,
         loadingLabel,
         children,
         disabled,
         ...props
      },
      ref
   ) => {
      const Comp = asChild ? Slot : 'button'

      if (asChild) {
         return (
            <Comp
               className={cn(buttonVariants({ variant, size, className }))}
               ref={ref}
               {...props}
            >
               {children}
            </Comp>
         )
      }

      return (
         <Comp
            className={cn(buttonVariants({ variant, size, className }))}
            ref={ref}
            aria-busy={loading || undefined}
            disabled={disabled ?? loading}
            {...props}
         >
            {loading ? (
               <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  {loadingLabel ?? children}
               </>
            ) : (
               children
            )}
         </Comp>
      )
   }
)
Button.displayName = 'Button'

/**
 * A link that is a button. Wrapping a `<button>` in `<a>` gives you two tab
 * stops and a nested interactive element; `asChild` moves the button styles
 * onto the anchor itself so there is exactly one.
 *
 * `children` is the link's *text* here, not the element to slot onto: the
 * component builds the anchor itself. `asChild` requires exactly one React
 * element child, so passing plain text through it would throw at render time.
 */
export const ButtonLink = React.forwardRef<
   HTMLAnchorElement,
   Omit<ButtonProps, 'asChild' | 'children'> &
      Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'children'> & {
         children?: React.ReactNode
      }
>(({ className, children, ...props }, ref) => (
   <a ref={ref} className={cn(buttonVariants({ className }))} {...props}>
      {children}
   </a>
))
ButtonLink.displayName = 'ButtonLink'

export { Button, buttonVariants }

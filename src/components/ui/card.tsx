import { cn } from '@/lib/utils'
import { type VariantProps, cva } from 'class-variance-authority'
import * as React from 'react'

const cardVariants = cva(
   'rounded-xl border bg-card text-card-foreground shadow',
   {
      variants: {
         variant: {
            default: '',
            /** De-emphasised panel used for secondary blocks. */
            muted: 'bg-muted-foreground/5',
            /** Skeleton state while data loads. */
            loading: 'animate-pulse',
            /** Shoppable product tile: softer corners, lift on hover. */
            product:
               'rounded-2xl border-border/70 bg-card shadow-sm transition-all duration-300 hover:shadow-lg',
         },
      },
      defaultVariants: {
         variant: 'default',
      },
   }
)

export interface CardProps
   extends
      React.HTMLAttributes<HTMLDivElement>,
      VariantProps<typeof cardVariants> {}

const Card = React.forwardRef<HTMLDivElement, CardProps>(
   ({ className, variant, ...props }, ref) => (
      <div
         ref={ref}
         className={cn(cardVariants({ variant }), className)}
         {...props}
      />
   )
)
Card.displayName = 'Card'

const CardHeader = React.forwardRef<
   HTMLDivElement,
   React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
   <div
      ref={ref}
      className={cn('flex flex-col space-y-1.5 p-6', className)}
      {...props}
   />
))
CardHeader.displayName = 'CardHeader'

const CardTitle = React.forwardRef<
   HTMLParagraphElement,
   React.HTMLAttributes<HTMLHeadingElement>
>(({ className, children, ...props }, ref) => (
   <h3
      ref={ref}
      className={cn('font-semibold leading-none tracking-normal', className)}
      {...props}
   >
      {children}
   </h3>
))
CardTitle.displayName = 'CardTitle'

const CardDescription = React.forwardRef<
   HTMLParagraphElement,
   React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
   <p
      ref={ref}
      className={cn('text-sm text-muted-foreground', className)}
      {...props}
   />
))
CardDescription.displayName = 'CardDescription'

const CardContent = React.forwardRef<
   HTMLDivElement,
   React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
   <div ref={ref} className={cn('p-6 pt-0', className)} {...props} />
))
CardContent.displayName = 'CardContent'

const cardFooterVariants = cva('flex items-center p-6 pt-0', {
   variants: {
      variant: {
         default: '',
         /** Footer separated from the body by a hairline rule. */
         divided: 'border-t border-border/60',
      },
   },
   defaultVariants: {
      variant: 'default',
   },
})

export interface CardFooterProps
   extends
      React.HTMLAttributes<HTMLDivElement>,
      VariantProps<typeof cardFooterVariants> {}

const CardFooter = React.forwardRef<HTMLDivElement, CardFooterProps>(
   ({ className, variant, ...props }, ref) => (
      <div
         ref={ref}
         className={cn(cardFooterVariants({ variant }), className)}
         {...props}
      />
   )
)
CardFooter.displayName = 'CardFooter'

export { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardContent }

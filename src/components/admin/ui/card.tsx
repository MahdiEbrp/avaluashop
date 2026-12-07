import { cn } from '@/lib/utils'
import * as React from 'react'

/**
 * The one card. There used to be two: a white one and a grey `bg-muted/5`
 * one, used interchangeably so the same screen could show both. A card is
 * always the surface colour, always has the hairline border, and always gets
 * the soft shadow — the border does the separation, the shadow only hints at
 * a layer.
 */
const Card = React.forwardRef<
   HTMLDivElement,
   React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
   <div
      ref={ref}
      className={cn(
         'bg-card text-card-foreground rounded-lg border border-border shadow-card',
         className
      )}
      {...props}
   />
))
Card.displayName = 'Card'

const CardHeader = React.forwardRef<
   HTMLDivElement,
   React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
   <div
      ref={ref}
      className={cn('flex flex-col gap-1 p-5', className)}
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
      className={cn('text-base font-semibold text-balance', className)}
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
      className={cn('text-xs text-muted-foreground', className)}
      {...props}
   />
))
CardDescription.displayName = 'CardDescription'

const CardContent = React.forwardRef<
   HTMLDivElement,
   React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
   <div ref={ref} className={cn('p-5 pt-0', className)} {...props} />
))
CardContent.displayName = 'CardContent'

const CardFooter = React.forwardRef<
   HTMLDivElement,
   React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
   <div
      ref={ref}
      className={cn('flex items-center p-5 pt-0', className)}
      {...props}
   />
))
CardFooter.displayName = 'CardFooter'

export { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardContent }

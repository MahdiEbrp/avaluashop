import { cn } from '@/lib/utils'
import { type VariantProps, cva } from 'class-variance-authority'
import * as React from 'react'

const badgeVariants = cva(
   'inline-flex items-center border rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2',
   {
      variants: {
         variant: {
            default:
               'bg-primary hover:bg-primary/80 border-transparent text-primary-foreground',
            secondary:
               'bg-secondary hover:bg-secondary/80 border-transparent text-secondary-foreground',
            destructive:
               'bg-destructive hover:bg-destructive/80 border-transparent text-destructive-foreground',
            outline: 'text-foreground',
            success:
               'border-transparent bg-success text-success-foreground hover:bg-success/90',
            warning:
               'border-transparent bg-warning-soft text-warning-foreground hover:bg-warning-soft/90',
            danger:
               'border-transparent bg-digikala-soft text-crimson hover:bg-digikala-soft/90',
         },
      },
      defaultVariants: {
         variant: 'default',
      },
   }
)

export interface BadgeProps
   extends
      React.HTMLAttributes<HTMLDivElement>,
      Omit<VariantProps<typeof badgeVariants>, 'variant'> {
   /** Accepted for backwards compatibility; alias of `variant`. */
   tone?: 'success' | 'warning' | 'danger' | 'default' | 'secondary' | 'outline'
   variant?: NonNullable<VariantProps<typeof badgeVariants>['variant']>
}

function Badge({ className, variant, tone, ...props }: Readonly<BadgeProps>) {
   return (
      <div
         className={cn(badgeVariants({ variant: tone ?? variant }), className)}
         {...props}
      />
   )
}

export { Badge, badgeVariants }

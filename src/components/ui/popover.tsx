'use client'

import { cn } from '@/lib/utils'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import { cva, type VariantProps } from 'class-variance-authority'
import * as React from 'react'

const Popover = PopoverPrimitive.Root

const PopoverTrigger = PopoverPrimitive.Trigger

/**
 * The popover shell owns its shape, so call sites pick a `tone`, not a border
 * or a radius: a panel that is a form (the product filters) is roomier and
 * taller than a menu of one-line choices (the row actions).
 */
const popoverVariants = cva(
   'text-popover-foreground z-50 outline-none animate-in data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2',
   {
      variants: {
         tone: {
            default: 'bg-popover w-72 rounded-md border p-4 shadow-md',
            panel: 'bg-popover shadow-popover w-88 rounded-lg border border-border p-4',
            menu: 'bg-popover shadow-popover w-44 rounded-sm border border-border p-1',
         },
      },
      defaultVariants: { tone: 'default' },
   }
)

const PopoverContent = React.forwardRef<
   React.ComponentRef<typeof PopoverPrimitive.Content>,
   React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content> &
      VariantProps<typeof popoverVariants>
>(({ className, align = 'center', sideOffset = 4, tone, ...props }, ref) => (
   <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
         ref={ref}
         align={align}
         sideOffset={sideOffset}
         className={cn(popoverVariants({ tone }), className)}
         {...props}
      />
   </PopoverPrimitive.Portal>
))
PopoverContent.displayName = PopoverPrimitive.Content.displayName

export { Popover, PopoverTrigger, PopoverContent, popoverVariants }

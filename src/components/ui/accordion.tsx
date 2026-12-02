'use client'

import { cn } from '@/lib/utils'
import * as AccordionPrimitive from '@radix-ui/react-accordion'
import { ChevronDownIcon } from 'lucide-react'

/**
 * Radix-based accordion (footer on mobile, expandable help blocks). Single or
 * multiple sections; full keyboard support comes from Radix.
 */
export const Accordion = AccordionPrimitive.Root

export function AccordionItem({
   className,
   ...props
}: Readonly<React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Item>>) {
   return (
      <AccordionPrimitive.Item
         className={cn('border-b border-border', className)}
         {...props}
      />
   )
}

export function AccordionTrigger({
   className,
   children,
   ...props
}: Readonly<
   React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Trigger>
>) {
   return (
      <AccordionPrimitive.Header className="flex">
         <AccordionPrimitive.Trigger
            className={cn(
               'flex flex-1 items-center justify-between gap-2 py-4 text-right text-sm font-bold text-foreground transition-colors hover:text-digikala [&[data-state=open]>svg]:rotate-180',
               className
            )}
            {...props}
         >
            {children}
            <ChevronDownIcon
               className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200"
               aria-hidden="true"
            />
         </AccordionPrimitive.Trigger>
      </AccordionPrimitive.Header>
   )
}

export function AccordionContent({
   className,
   children,
   ...props
}: Readonly<
   React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Content>
>) {
   return (
      <AccordionPrimitive.Content
         className="overflow-hidden text-sm data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down"
         {...props}
      >
         <div className={cn('pb-4', className)}>{children}</div>
      </AccordionPrimitive.Content>
   )
}

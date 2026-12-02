'use client'

import { cn } from '@/lib/utils'
import {
   Dialog,
   DialogContent,
   DialogDescription,
   DialogTitle,
} from '@/components/ui/dialog'

/**
 * Focused dialog primitive for the Digikala shell (address picker, lightbox).
 * Radix handles the focus trap, Escape and scroll-lock; this component adds
 * sizing and the title/description row.
 */
export function Modal({
   isOpen,
   onClose,
   title,
   description,
   children,
   size = 'md',
   hideChrome = false,
   className,
}: Readonly<{
   isOpen: boolean
   onClose: () => void
   title: string
   description?: string
   children?: React.ReactNode
   /** `fullscreen` is used by the image lightbox. */
   size?: 'md' | 'lg' | 'fullscreen'
   /** Removes padding and the title row for edge-to-edge content (lightbox);
      the title stays in the accessibility tree. */
   hideChrome?: boolean
   className?: string
}>) {
   return (
      <Dialog
         open={isOpen}
         onOpenChange={(open) => {
            /* v8 ignore next -- Radix only ever requests close here (no Trigger is rendered) */
            if (!open) onClose()
         }}
      >
         <DialogContent
            className={cn(
               size === 'md' && 'sm:max-w-md',
               size === 'lg' && 'sm:max-w-2xl',
               size === 'fullscreen' &&
                  'h-svh w-svw max-w-none gap-0 border-0 bg-black/90 p-0 sm:max-w-none',
               hideChrome && [
                  'gap-0 p-0',
                  /* Keep Radix's built-in close button, recolored for the black lightbox. */
                  '[&>button:last-child]:text-white [&>button:last-child]:opacity-90 [&>button:last-child]:hover:opacity-100',
               ],
               className
            )}
         >
            {hideChrome ? (
               <DialogTitle className="sr-only">{title}</DialogTitle>
            ) : (
               <div className="mb-1">
                  <DialogTitle className="text-base font-bold">
                     {title}
                  </DialogTitle>
                  {description ? (
                     <DialogDescription className="mt-1 text-xs text-muted-foreground">
                        {description}
                     </DialogDescription>
                  ) : null}
               </div>
            )}
            {children}
         </DialogContent>
      </Dialog>
   )
}

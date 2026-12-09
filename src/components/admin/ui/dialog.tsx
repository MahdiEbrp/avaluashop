'use client'

import { cn } from '@/lib/utils'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Cross2Icon } from '@radix-ui/react-icons'
import { useTranslations } from 'next-intl'
import * as React from 'react'

const Dialog = DialogPrimitive.Root

const DialogTrigger = DialogPrimitive.Trigger

const DialogPortal = DialogPrimitive.Portal

const DialogClose = DialogPrimitive.Close

const DialogOverlay = React.forwardRef<
   React.ComponentRef<typeof DialogPrimitive.Overlay>,
   React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
   <DialogPrimitive.Overlay
      ref={ref}
      className={cn(
         'fixed inset-0 z-50 bg-black/40 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
         className
      )}
      {...props}
   />
))
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName

const DialogContent = React.forwardRef<
   React.ComponentRef<typeof DialogPrimitive.Content>,
   React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>
>(({ className, children, ...props }, ref) => {
   const t = useTranslations('common')

   return (
      <DialogPortal>
         <DialogOverlay />
         <DialogPrimitive.Content
            ref={ref}
            /* The dialog enters from the centre — fade plus a 95→100% scale.
               It used to slide in from the left, which is wrong in RTL and
               also wrong in a centred modal: the motion fought the position. */
            className={cn(
               /* `left-1/2` + `-translate-x-1/2`, not the logical pair: in RTL
                  `start-1/2` resolves to `right: 50%`, while `-translate-x-1/2`
                  stays physical, so the two pushed in the same direction and the
                  dialog sat half a width past centre. Physical centring is
                  direction-agnostic, which is exactly what a centred modal
                  wants. */
               'bg-popover text-popover-foreground shadow-popover fixed left-1/2 top-1/2 z-50 grid w-full max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 rounded-3xl border border-border p-6',
               'mx-4 sm:mx-0',
               'max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-auto max-sm:mx-0 max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none',
               /* A dialog taller than the screen used to overflow off the top:
                  on a phone this sheet is anchored to the bottom, so the
                  header and the close button scrolled out of reach with no way
                  to get them back. Capping the height and letting the content
                  scroll keeps the frame itself on screen. */
               'max-h-dialog overflow-y-auto max-sm:max-h-dialog-phone',
               'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95',
               'max-sm:data-[state=closed]:slide-out-to-bottom max-sm:data-[state=open]:slide-in-from-bottom',
               className
            )}
            {...props}
         >
            {children}
            {/* Logical inset: `end-4` puts the close button at the inline-end
               edge, which is the left corner in RTL. `right-4` pinned it to the
               physical right in every direction. */}
            <DialogPrimitive.Close className="text-muted-foreground hover:bg-secondary hover:text-foreground absolute end-4 top-4 grid size-8 place-items-center rounded-sm transition-colors focus:outline-none disabled:pointer-events-none">
               <Cross2Icon className="size-4" />
               <span className="sr-only">{t('close')}</span>
            </DialogPrimitive.Close>
         </DialogPrimitive.Content>
      </DialogPortal>
   )
})
DialogContent.displayName = DialogPrimitive.Content.displayName

const DialogHeader = ({
   className,
   ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
   <div
      className={cn('flex flex-col gap-1.5 text-start', className)}
      {...props}
   />
)
DialogHeader.displayName = 'DialogHeader'

const DialogFooter = ({
   className,
   ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
   <div
      className={cn(
         'flex flex-col-reverse gap-2 sm:flex-row sm:justify-end',
         className
      )}
      {...props}
   />
)
DialogFooter.displayName = 'DialogFooter'

const DialogTitle = React.forwardRef<
   React.ComponentRef<typeof DialogPrimitive.Title>,
   React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
   <DialogPrimitive.Title
      ref={ref}
      className={cn('text-lg font-semibold', className)}
      {...props}
   />
))
DialogTitle.displayName = DialogPrimitive.Title.displayName

const DialogDescription = React.forwardRef<
   React.ComponentRef<typeof DialogPrimitive.Description>,
   React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
   <DialogPrimitive.Description
      ref={ref}
      className={cn('text-sm text-muted-foreground', className)}
      {...props}
   />
))
DialogDescription.displayName = DialogPrimitive.Description.displayName

export {
   Dialog,
   DialogPortal,
   DialogOverlay,
   DialogTrigger,
   DialogClose,
   DialogContent,
   DialogHeader,
   DialogFooter,
   DialogTitle,
   DialogDescription,
}

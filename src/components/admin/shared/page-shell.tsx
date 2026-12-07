import { cn } from '@/lib/utils'

/**
 * One page template. Content caps at 1440px, horizontal padding is a single
 * value, sections are 24px apart and the page ends with 48px of breathing
 * room. Pages used to pick their own padding out of three different sets,
 * which is why the left edge of a table never lined up with the heading
 * above it.
 *
 * `bleed` drops the horizontal padding for a page that renders its own
 * full-width chrome (the wizard, which has its own sticky bar).
 */
export function AdminPage({
   children,
   className,
   bleed = false,
}: Readonly<{
   children: React.ReactNode
   className?: string
   bleed?: boolean
}>) {
   return (
      <div
         className={cn(
            'mx-auto w-full max-w-360 pb-12',
            bleed ? 'px-0' : 'px-4 sm:px-6 lg:px-8',
            className
         )}
      >
         {children}
      </div>
   )
}

/** 24px between sections, nothing else. */
export function AdminPageSection({
   children,
   className,
}: Readonly<{ children: React.ReactNode; className?: string }>) {
   return <section className={cn('flex flex-col gap-6', className)}>{children}</section>
}

import { cn } from '@/lib/utils'

/**
 * One page template. Content caps at 1440px, vertical rhythm is a single
 * value, and the page ends with 48px of breathing room. Pages used to pick
 * their own padding out of three different sets, which is why the left edge
 * of a table never lined up with the heading above it.
 *
 * Horizontal padding is deliberately *not* here: it belongs to the shell's
 * `<main>`, so that a page which forgot to use this wrapper still lands on
 * the same gutter as every other one. Adding `px-*` here would double it.
 */
export function AdminPage({
   children,
   className,
}: Readonly<{
   children: React.ReactNode
   className?: string
}>) {
   return (
      <div className={cn('mx-auto w-full max-w-360 pb-12', className)}>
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

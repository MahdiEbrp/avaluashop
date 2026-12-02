import { cn } from '@/lib/utils'

/**
 * Loading placeholder. A single pulsing block — compose with grid/flex for
 * card-shaped skeletons. `aria-hidden` because the surrounding region should
 * carry `aria-busy` instead.
 */
export function Skeleton({
   className,
   ...props
}: Readonly<React.HTMLAttributes<HTMLDivElement>>) {
   return (
      <div
         aria-hidden="true"
         className={cn(
            'animate-pulse rounded-lg bg-muted',
            className
         )}
         {...props}
      />
   )
}

/** A product-card-shaped skeleton for listing grids. */
export function ProductCardSkeleton() {
   return (
      <div
         aria-hidden="true"
         className="overflow-hidden rounded-2xl border border-border bg-card"
      >
         <Skeleton className="aspect-4/5 w-full rounded-none" />
         <div className="space-y-2 p-3">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-6 w-24" />
         </div>
      </div>
   )
}

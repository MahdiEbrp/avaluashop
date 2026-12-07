import { Skeleton } from '@/components/ui/skeleton'

const CardShell = () => (
   <div className="h-36 rounded-md border border-border bg-card p-4">
      <div className="flex items-center justify-between">
         <Skeleton className="h-9 w-9" />
         <Skeleton className="h-6 w-14" />
      </div>
      <Skeleton className="mt-3 h-4 w-24" />
      <Skeleton className="mt-2 h-8 w-32" />
   </div>
)

/** Matches the KPI row: one wide revenue tile + three small tiles. */
export const KpiRowSkeleton = () => (
   <div aria-busy className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
      <div className="col-span-2 flex h-36 flex-col justify-between rounded-md border border-border bg-card p-4 lg:col-span-2">
         <div className="flex items-center justify-between">
            <Skeleton className="h-9 w-9" />
            <Skeleton className="h-6 w-14" />
         </div>
         <Skeleton className="h-10 w-40" />
      </div>
      <CardShell />
      <CardShell />
      <CardShell />
   </div>
)

export const NeedsAttentionSkeleton = () => (
   <div
      aria-busy
      className="flex h-12 items-center gap-2 rounded-md border border-border bg-card px-4"
   >
      <Skeleton className="h-5 w-5" />
      <Skeleton className="h-4 w-56" />
   </div>
)

/** Matches the revenue chart block. */
export const ChartSkeleton = () => (
   <div
      aria-busy
      className="rounded-md border border-border bg-card p-4 sm:p-5"
   >
      <div className="mb-4 flex items-center justify-between">
         <Skeleton className="h-5 w-28" />
         <Skeleton className="h-4 w-36" />
      </div>
      <Skeleton className="h-56 w-full" />
   </div>
)

/** Matches the bottom two-column row (table + best sellers). */
export const ListsSkeleton = () => (
   <div aria-busy className="grid grid-cols-1 gap-4 lg:grid-cols-5">
      <div className="rounded-md border border-border bg-card p-4 lg:col-span-3">
         <Skeleton className="mb-3 h-5 w-32" />
         {['a', 'b', 'c', 'd', 'e'].map((key) => (
            <Skeleton key={key} className="mt-2 h-11 w-full" />
         ))}
      </div>
      <div className="rounded-md border border-border bg-card p-4 lg:col-span-2">
         <Skeleton className="mb-3 h-5 w-40" />
         {['a', 'b', 'c', 'd', 'e'].map((key) => (
            <Skeleton key={key} className="mt-2 h-12 w-full" />
         ))}
      </div>
   </div>
)

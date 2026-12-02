import {
   ChartSkeleton,
   KpiRowSkeleton,
   ListsSkeleton,
   NeedsAttentionSkeleton,
} from '@/components/admin/dashboard/skeletons'

/**
 * Card-shaped loading state for /admin only (this route group wraps just the
 * dashboard index, never the sibling sections).
 */
export default function DashboardLoading() {
   return (
      <div className="flex-col" aria-busy="true" data-testid="dashboard-loading">
         <div className="flex-1 space-y-4 pt-4 sm:pt-6">
            <div className="h-9 w-64 animate-pulse rounded-md bg-muted" />
            <NeedsAttentionSkeleton />
            <KpiRowSkeleton />
            <ChartSkeleton />
            <ListsSkeleton />
         </div>
      </div>
   )
}

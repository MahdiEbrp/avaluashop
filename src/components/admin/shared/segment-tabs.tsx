import { cn } from '@/lib/utils'
import Link from 'next/link'

export interface SegmentTab {
   id: string
   label: string
   count: string
   href: string
   /** The tone of the count, not of the tab: one tab is not "greener". */
   dot?: 'success' | 'warning' | 'danger' | 'brand'
}

const DOT: Record<NonNullable<SegmentTab['dot']>, string> = {
   success: 'bg-tone-success',
   warning: 'bg-tone-warning',
   danger: 'bg-tone-danger',
   brand: 'bg-brand',
}

/**
 * Segmented tabs that double as a quick filter.
 *
 * Four stat cards used to sit above the table and pushed it below the fold.
 * They answered the same question the table's filter does — how many are low on
 * stock — so they are one control now: the counts *are* the filters, and the
 * table moves up by a full row of cards.
 */
export function SegmentTabs({
   tabs,
   activeId,
   label,
}: Readonly<{ tabs: SegmentTab[]; activeId: string; label: string }>) {
   return (
      <div
         role="tablist"
         aria-label={label}
         className="bg-secondary flex flex-wrap items-center gap-1 rounded-sm p-1"
      >
         {tabs.map((tab) => {
            const active = tab.id === activeId
            return (
               <Link
                  key={tab.id}
                  href={tab.href}
                  role="tab"
                  aria-selected={active}
                  className={cn(
                     'inline-flex h-8 items-center gap-1.5 rounded-sm px-3 text-xs whitespace-nowrap transition-colors',
                     active
                        ? 'bg-card text-foreground shadow-card font-semibold'
                        : 'text-muted-foreground hover:text-foreground'
                  )}
               >
                  {tab.dot ? (
                     <span
                        aria-hidden
                        className={cn('size-1.5 rounded-full', DOT[tab.dot])}
                     />
                  ) : null}
                  <span>{tab.label}</span>
                  <span className="text-muted-foreground tabular-nums">
                     {tab.count}
                  </span>
               </Link>
            )
         })}
      </div>
   )
}

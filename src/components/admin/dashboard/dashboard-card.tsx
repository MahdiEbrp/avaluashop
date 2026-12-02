import { cn } from '@/lib/utils'
import { ArrowLeft } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'

interface DashboardCardProps {
   title: string
   /** Optional «همه …» link pinned to the card's top corner. */
   viewAll?: { label: string; href: string }
   className?: string
   children: ReactNode
}

/** Shared card chrome for the dashboard sections (1px border, radius 12px, no shadow). */
export const DashboardCard = ({
   title,
   viewAll,
   className,
   children,
}: Readonly<DashboardCardProps>) => (
   <section
      className={cn(
         'animate-card-in rounded-md border border-border bg-card p-4 transition-shadow duration-200 sm:p-5',
         className
      )}
   >
      <header className="mb-3 flex items-center justify-between gap-3">
         <h2 className="text-base font-semibold">{title}</h2>
         {viewAll ? (
            <Link
               href={viewAll.href}
               className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground"
            >
               {viewAll.label}
               <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            </Link>
         ) : null}
      </header>
      {children}
   </section>
)

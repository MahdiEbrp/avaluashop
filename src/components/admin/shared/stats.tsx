import { cn } from '@/lib/utils'

export interface AdminStatItem {
   id: string
   label: string
   value: string | number
   /** Accents the value; defaults to the foreground tone. */
   tone?: 'default' | 'success' | 'warning' | 'danger'
}

const toneClasses: Record<NonNullable<AdminStatItem['tone']>, string> = {
   default: 'text-foreground',
   success: 'text-emerald-600 dark:text-emerald-400',
   warning: 'text-amber-600 dark:text-amber-400',
   danger: 'text-red-600 dark:text-red-400',
}

/** Responsive strip of small KPI cards used above admin list pages. */
export function AdminStats({ items }: Readonly<{ items: AdminStatItem[] }>) {
   return (
      <dl className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 xl:grid-cols-4">
         {items.map((item) => (
            <div
               key={item.id}
               className="rounded-xl border border-border bg-card px-3 py-2.5 shadow-sm sm:px-4 sm:py-3"
            >
               <dt className="text-2xs font-medium text-muted-foreground">
                  {item.label}
               </dt>
               <dd
                  className={cn(
                     'mt-1 text-lg font-bold tabular-nums sm:text-xl',
                     toneClasses[item.tone ?? 'default']
                  )}
               >
                  {item.value}
               </dd>
            </div>
         ))}
      </dl>
   )
}

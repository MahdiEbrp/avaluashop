import { cn } from '@/lib/utils'
import type { TechSpecGroup } from '@/types/product'

/**
 * «مشخصات فنی» — specification groups as striped definition lists. Purely
 * data-driven; the page builds rows from real product fields only.
 */
export function TechSpecsTable({
   groups,
   title,
   className,
}: Readonly<{
   groups: TechSpecGroup[]
   title: string
   className?: string
}>) {
   const nonEmpty = groups.filter((group) => group.rows.length > 0)
   if (nonEmpty.length === 0) return null

   /* A single section needs no heading: the table's own title already says
      «مشخصات فنی», and a lone «سایر مشخصات» above a group of rows is a second
      heading for the same thing. Sections only start earning their titles when
      there is more than one to tell apart. */
   const showGroupHeadings = nonEmpty.length > 1

   return (
      <section
         id="specs"
         aria-label={title}
         className={cn(
            'scroll-mt-28 rounded-2xl border border-border bg-card p-4 md:p-6',
            className
         )}
      >
         <h2 className="mb-4 text-sm font-bold text-foreground md:text-base">
            {title}
         </h2>
         <div className="flex flex-col gap-5">
            {nonEmpty.map((group) => (
               <div key={group.title}>
                  {/* A row whose label repeats the section title is dropped
                      into the section silently — the heading already said it.
                      This is the «وزن» above a row called «وزن» bug. */}
                  {showGroupHeadings &&
                  !(
                     group.rows.length === 1 &&
                     group.rows[0].label === group.title
                  ) ? (
                     <h3 className="mb-2 text-xs font-bold text-muted-foreground">
                        {group.title}
                     </h3>
                  ) : null}
                  <dl className="overflow-hidden rounded-xl border border-border">
                     {group.rows.map((row, index) => (
                        <div
                           key={`${row.label}-${index}`}
                           className={cn(
                              'grid grid-cols-2 gap-2 p-2.5 text-xs md:grid-cols-3',
                              index % 2 === 0 ? 'bg-secondary/60' : 'bg-card'
                           )}
                        >
                           <dt className="text-muted-foreground">{row.label}</dt>
                           <dd className="font-medium text-foreground md:col-span-2">
                              {row.value}
                           </dd>
                        </div>
                     ))}
                  </dl>
               </div>
            ))}
         </div>
      </section>
   )
}

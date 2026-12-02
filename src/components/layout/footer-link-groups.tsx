'use client'

import {
   Accordion,
   AccordionContent,
   AccordionItem,
   AccordionTrigger,
} from '@/components/ui/accordion'
import { cn } from '@/lib/utils'
import Link from 'next/link'

export interface FooterLinkGroup {
   title: string
   links: { title: string; href: string }[]
}

/**
 * The link columns: static columns on md+, a single-open accordion on mobile.
 * Split out so the footer itself stays a server component.
 */
export function FooterLinkGroups({
   groups,
   className,
}: Readonly<{
   groups: FooterLinkGroup[]
   className?: string
}>) {
   return (
      <>
         {/* md and up: static columns */}
         <div
            className={cn(
               'hidden gap-7 text-right sm:grid sm:grid-cols-3',
               className
            )}
         >
            {groups.map((group) => (
               <div key={group.title}>
                  <h2 className="mb-3 text-xs font-extrabold text-foreground">
                     {group.title}
                  </h2>
                  <ul className="space-y-2">
                     {group.links.map((link) => (
                        <li key={`${group.title}-${link.href}`}>
                           <Link
                              href={link.href}
                              className="text-[11px] text-muted-foreground transition-colors hover:text-digikala"
                           >
                              {link.title}
                           </Link>
                        </li>
                     ))}
                  </ul>
               </div>
            ))}
         </div>

         {/* <md: single-open accordion */}
         <Accordion
            type="single"
            collapsible
            className="w-full sm:hidden"
            defaultValue={groups[0]?.title}
         >
            {groups.map((group) => (
               <AccordionItem key={group.title} value={group.title}>
                  <AccordionTrigger>{group.title}</AccordionTrigger>
                  <AccordionContent>
                     <ul className="space-y-2.5">
                        {group.links.map((link) => (
                           <li key={`${group.title}-${link.href}`}>
                              <Link
                                 href={link.href}
                                 className="text-xs text-muted-foreground transition-colors hover:text-digikala"
                              >
                                 {link.title}
                              </Link>
                           </li>
                        ))}
                     </ul>
                  </AccordionContent>
               </AccordionItem>
            ))}
         </Accordion>
      </>
   )
}

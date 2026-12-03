'use client'

import { cn } from '@/lib/utils'
import { Menu, X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'

import { buildAdminNavRoutes } from './nav-routes'
import { Button } from './ui/button'

/**
 * Collapsible admin navigation for viewports below `lg`. Rendered inside the
 * relatively-positioned navbar so the panel overlays the page edge-to-edge
 * without any horizontal overflow.
 */
export const AdminMobileNav = () => {
   const t = useTranslations('adminNav')
   const pathname = usePathname()
   const [open, setOpen] = useState(false)
   const routes = buildAdminNavRoutes(t, pathname)

   return (
      <div className="lg:hidden">
         <Button
            variant="outline"
            size="icon"
            aria-expanded={open}
            aria-controls="admin-mobile-nav"
            aria-label={t('menuToggleAria')}
            onClick={() => {
               setOpen((previous) => !previous)
            }}
         >
            {open ? (
               <X className="h-4 w-4" aria-hidden />
            ) : (
               <Menu className="h-4 w-4" aria-hidden />
            )}
         </Button>
         {open && (
            <nav
               id="admin-mobile-nav"
               aria-label={t('sectionsAria')}
               className="absolute inset-x-0 top-14 z-40 border-b border-border bg-background shadow-lg"
            >
               <div className="grid grid-cols-2 gap-2 p-3 min-[400px]:grid-cols-3 sm:grid-cols-4">
                  {routes.map(({ href, label, icon: Icon, active }) => (
                     <Link
                        key={href}
                        href={href}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => {
                           setOpen(false)
                        }}
                        className={cn(
                           'flex flex-col items-center gap-1.5 rounded-xl px-3 py-3 text-center text-xs leading-4 transition-all',
                           active
                              ? 'bg-primary font-semibold text-primary-foreground shadow-sm'
                              : 'bg-muted/50 text-muted-foreground hover:bg-muted'
                        )}
                     >
                        <Icon className="h-5 w-5" aria-hidden />
                        {label}
                     </Link>
                  ))}
               </div>
            </nav>
         )}
      </div>
   )
}

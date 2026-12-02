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
   const routes = buildAdminNavRoutes(t)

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
               className="absolute inset-x-0 top-16 z-40 border-b bg-background shadow-md"
            >
               <div className="grid grid-cols-2 gap-1.5 p-3 min-[400px]:grid-cols-3 sm:grid-cols-4">
                  {routes.map((route) => (
                     <Link
                        key={route.href}
                        href={route.href}
                        onClick={() => {
                           setOpen(false)
                        }}
                        className={cn(
                           'rounded-md px-3 py-2.5 text-center text-xs transition-colors hover:bg-muted',
                           pathname.startsWith(route.href)
                              ? 'bg-primary/5 font-semibold text-primary'
                              : 'text-muted-foreground'
                        )}
                     >
                        {route.label}
                     </Link>
                  ))}
               </div>
            </nav>
         )}
      </div>
   )
}

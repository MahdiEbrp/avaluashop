'use client'

import { cn } from '@/lib/utils'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

import { buildAdminNavRoutes } from './nav-routes'

export function MainNav({
   className,
   ...props
}: Readonly<React.HTMLAttributes<HTMLElement>>) {
   const t = useTranslations('adminNav')
   const pathname = usePathname()
   const routes = buildAdminNavRoutes(t)

   return (
      <nav
         className={cn('flex items-center gap-4 lg:gap-6', className)}
         {...props}
      >
         {routes.map((route) => (
            <Link
               key={route.href}
               href={route.href}
               className={cn(
                  'text-sm transition-colors hover:text-primary',
                  pathname.startsWith(route.href)
                     ? 'font-semibold'
                     : 'font-light text-muted-foreground'
               )}
            >
               {route.label}
            </Link>
         ))}
      </nav>
   )
}

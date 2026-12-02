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
   const routes = buildAdminNavRoutes(t, pathname)

   return (
      <nav
         aria-label={t('sectionsAria')}
         className={cn(
            'scrollbar-none flex items-center gap-1.5 overflow-x-auto whitespace-nowrap',
            className
         )}
         {...props}
      >
         {routes.map(({ href, label, icon: Icon, active }) => (
            <Link
               key={href}
               href={href}
               aria-current={active ? 'page' : undefined}
               className={cn(
                  'inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs transition-all',
                  active
                     ? 'bg-primary font-semibold text-primary-foreground shadow-sm'
                     : 'font-light text-muted-foreground hover:bg-muted hover:text-foreground'
               )}
            >
               <Icon className="h-4 w-4 shrink-0" aria-hidden />
               {label}
            </Link>
         ))}
      </nav>
   )
}

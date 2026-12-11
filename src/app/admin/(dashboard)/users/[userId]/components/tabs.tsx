'use client'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'

/**
 * The six tabs of a user's file.
 *
 * Same reasoning as the segment tabs on the list: they are links, because the
 * server decides what to render from the URL. A client-side tab state would
 * mean the first paint shows the "overview" and only then swaps — which is
 * visible, and makes a deep link to "orders" impossible.
 *
 * `access` is only offered for an account that holds a role, and `security` is
 * the reader's own tab: these are passed in rather than derived here, because
 * this component has no business knowing about the permission matrix.
 */
export const USER_TABS = [
   'overview',
   'orders',
   'addresses',
   'payments',
   'reviews',
   /* Administrators only, and it appears on someone else's file: it is where
      their roles change. */
   'access',
   'activity',
   /* The reader's own account only: password, sessions and the manual
      verification actions. It is hidden, not disabled, for another user's file
      — this tab changes how the *viewer* signs in. */
   'security',
] as const
export type UserTab = (typeof USER_TABS)[number]

export function isUserTab(value: unknown): value is UserTab {
   return (
      typeof value === 'string' && (USER_TABS as readonly string[]).includes(value)
   )
}

export function UserTabs({
   active,
   counts,
   hideSecurity = false,
}: Readonly<{
   active: UserTab
   counts: Partial<Record<UserTab, number>>
   /** True for someone else's file: the security tab acts on the viewer. */
   hideSecurity?: boolean
}>) {
   const t = useTranslations('adminUsers')
   const params = useSearchParams()
   const pathname = usePathname()

   const hrefFor = (tab: UserTab) => {
      const next = new URLSearchParams(params.toString())
      /* The overview is the default, so it is the absence of `tab` — one URL
         per page, not two that render the same thing. */
      if (tab === 'overview') {
         next.delete('tab')
      } else {
         next.set('tab', tab)
      }
      const query = next.toString()
      return query ? `${pathname}?${query}` : pathname
   }

   return (
      <nav
         aria-label={t('tabsLabel')}
         className="flex flex-wrap gap-1 border-b border-border"
      >
         {USER_TABS.filter((tab) => !(hideSecurity && tab === 'security')).map((tab) => {
            const isActive = tab === active
            const count = counts[tab]
            return (
               <Link
                  key={tab}
                  href={hrefFor(tab)}
                  aria-current={isActive ? 'page' : undefined}
                  className={[
                     'border-b-2 px-3 py-2 text-sm transition-colors',
                     isActive
                        ? 'border-primary font-semibold text-foreground'
                        : 'border-transparent text-muted-foreground hover:text-foreground',
                  ].join(' ')}
               >
                  {t(`tab_${tab}`)}
                  {typeof count === 'number' ? (
                     <span className="ms-1.5 rounded-md bg-secondary px-1.5 text-2xs tabular-nums text-muted-foreground">
                        {new Intl.NumberFormat('fa-IR').format(count)}
                     </span>
                  ) : null}
               </Link>
            )
         })}
      </nav>
   )
}

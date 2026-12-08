'use client'

import { Button } from '@/components/admin/ui/button'
import { cn } from '@/lib/utils'
import {
   ChevronLeft,
   ExternalLink,
   LogOut,
   Monitor,
   Moon,
   PanelLeftClose,
   PanelLeftOpen,
   Store,
   Sun,
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useTheme } from 'next-themes'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import * as React from 'react'

import { ConfirmDialog } from './confirm-dialog'
import { buildAdminNavGroups } from './nav-routes'
import { Badge } from './ui/badge'

const SIDEBAR_WIDTH = 'w-62'
const SIDEBAR_COLLAPSED = 'w-18'

/*
 * Hidden below `lg`, where `AdminMobileNav` in the top bar is the navigation.
 *
 * Both rails visible at once was the original defect: on a 390px phone this
 * 248px column left 142px for the table, so every admin page was a sliver of
 * content beside a full-height menu. Two navigations for two viewports is
 * cheaper than making one rail behave like a drawer.
 */
const SIDEBAR_DESKTOP_ONLY = 'max-lg:hidden'

interface AdminSidebarProps {
   /** Pending order count, rendered as a small pill on the orders item. */
   pendingOrders?: number
   user?: { name: string | null; email: string | null }
}

function readStoredCollapsed(): boolean {
   try {
      return globalThis.localStorage.getItem('admin:sidebar') === 'collapsed'
   } catch {
      /* Private mode: fall back to expanded. */
      return false
   }
}

function useStoredCollapsed(): [boolean, (next: boolean) => void] {
   /* Lazy initialiser, not an effect: reading storage in an effect sets state
      on the first paint and costs a second render for a one-bit preference. */
   const [collapsed, setCollapsed] = React.useState(readStoredCollapsed)

   const update = React.useCallback((next: boolean) => {
      setCollapsed(next)
      try {
         globalThis.localStorage.setItem(
            'admin:sidebar',
            next ? 'collapsed' : 'expanded'
         )
      } catch {
         /* Storage is best-effort. */
      }
   }, [])

   return [collapsed, update]
}

/**
 * The right-hand sidebar in RTL. Logo and store name at the top, groups in the
 * middle, the account menu pinned at the bottom.
 *
 * Active state: a near-black filled item on an 8% accent wash with a 3px bar
 * against the start edge. Inactive items are grey with a soft hover. Filled
 * black instead of the brand pink because pink is an accent here, and ten
 * pink items would read as ten primary actions.
 */
export function AdminSidebar({
   pendingOrders = 0,
   user,
}: Readonly<AdminSidebarProps>) {
   const t = useTranslations('adminNav')
   const pathname = usePathname()
   const [collapsed, setCollapsed] = useStoredCollapsed()
   const groups = buildAdminNavGroups((key) => t(key as never), pathname)

   return (
      <aside
         className={cn(
            /* No `overflow-hidden` here: the account menu deliberately opens
               *outside* the collapsed rail, so the aside must not clip it. The
               nav below owns its own overflow instead. */
            'bg-card flex h-full shrink-0 flex-col border-e border-border transition-all duration-200',
            collapsed ? SIDEBAR_COLLAPSED : SIDEBAR_WIDTH,
            SIDEBAR_DESKTOP_ONLY
         )}
      >
         {/* Logo + store name */}
         <div
            className={cn(
               'flex h-16 shrink-0 items-center gap-2.5 border-b border-border',
               collapsed ? 'justify-center px-3' : 'px-4'
            )}
         >
            <Link
               href="/admin"
               className="flex min-w-0 items-center gap-2.5"
               aria-label={t('panelTitle')}
            >
               <span className="bg-primary text-primary-foreground grid size-9 shrink-0 place-items-center rounded-sm">
                  <Store className="size-4.5" aria-hidden />
               </span>
               {collapsed ? null : (
                  <span className="flex min-w-0 flex-col leading-tight">
                     <span className="truncate text-sm font-semibold">
                        {t('panelSubtitle')}
                     </span>
                     <span className="text-muted-foreground truncate text-xs">
                        {t('panelTitle')}
                     </span>
                  </span>
               )}
            </Link>
         </div>

         {/* Groups */}
         {/* `scrollbar-none` was hiding the one cue that told you there was
             more nav below. The nav keeps its own scroll; the bar is thin and
             only appears when the list actually overflows. */}
         <nav
            aria-label={t('sectionsAria')}
            className="admin-scrollbar flex-1 overflow-y-auto overflow-x-hidden px-2 py-3"
         >
            {groups.map((group, index) => (
               <div key={group.titleKey ?? `group-${index}`} className="mb-1">
                  {group.titleKey && !collapsed ? (
                     <p className="text-muted-foreground px-3 pt-4 pb-1.5 text-xs font-medium">
                        {t(group.titleKey as never)}
                     </p>
                  ) : null}
                  {group.titleKey && collapsed ? (
                     <div
                        aria-hidden
                        className="bg-border mx-auto my-2 h-px w-6"
                     />
                  ) : null}
                  <ul className="flex flex-col gap-0.5">
                     {group.items.map((item) => {
                        const Icon = item.icon
                        return (
                           <li key={item.href}>
                              <Link
                                 href={item.href}
                                 aria-current={item.active ? 'page' : undefined}
                                 title={collapsed ? item.label : undefined}
                                 className={cn(
                                    'group relative flex h-10 items-center gap-2.5 rounded-sm text-sm transition-colors',
                                    collapsed ? 'justify-center px-0' : 'px-3',
                                    item.active
                                       ? 'bg-accent text-accent-foreground font-semibold'
                                       : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                                 )}
                              >
                                 {item.active ? (
                                    <span
                                       aria-hidden
                                       className="bg-brand absolute inset-y-1.5 start-0 w-0.75 rounded-full"
                                    />
                                 ) : null}
                                 <Icon
                                    className="size-4.5 shrink-0"
                                    aria-hidden
                                 />
                                 {collapsed ? null : (
                                    <span className="truncate">
                                       {item.label}
                                    </span>
                                 )}
                                 {!collapsed &&
                                 item.href === '/admin/orders' &&
                                 pendingOrders > 0 ? (
                                    <Badge
                                       tone="warning"
                                       dot={false}
                                       className="ms-auto px-1.5 py-0 tabular-nums"
                                    >
                                       {pendingOrders}
                                    </Badge>
                                 ) : null}
                              </Link>
                           </li>
                        )
                     })}
                  </ul>
               </div>
            ))}
         </nav>

         {/* Collapse toggle */}
         <div className="border-border border-t p-2">
            <Button
               variant="ghost"
               size="sm"
               onClick={() => {
                  setCollapsed(!collapsed)
               }}
               className={cn('w-full', collapsed ? 'px-0' : 'justify-start')}
               aria-label={
                  collapsed ? t('expandSidebar') : t('collapseSidebar')
               }
            >
               {/* Mirrored in RTL: `PanelLeft*` points at the sidebar on an
                  LTR page, and the sidebar is on the right here, so the arrow
                  has to point the other way. */}
               {collapsed ? (
                  <PanelLeftOpen
                     className="size-4 rtl:-scale-x-100"
                     aria-hidden
                  />
               ) : (
                  <>
                     <PanelLeftClose
                        className="size-4 rtl:-scale-x-100"
                        aria-hidden
                     />
                     <span>{t('collapseSidebar')}</span>
                  </>
               )}
            </Button>
         </div>

         {/* Account */}
         <div className="border-border border-t p-2">
            <AccountMenu user={user} collapsed={collapsed} />
         </div>
      </aside>
   )
}

function AccountMenu({
   user,
   collapsed,
}: Readonly<{
   user?: { name: string | null; email: string | null }
   collapsed: boolean
}>) {
   const t = useTranslations('adminNav')
   const { theme, setTheme } = useTheme()
   const [open, setOpen] = React.useState(false)
   const [logoutOpen, setLogoutOpen] = React.useState(false)
   const [pending, setPending] = React.useState(false)
   const containerRef = React.useRef<HTMLDivElement>(null)

   React.useEffect(() => {
      if (!open) return
      const onPointerDown = (event: MouseEvent) => {
         if (!containerRef.current?.contains(event.target as Node)) {
            setOpen(false)
         }
      }
      const onKeyDown = (event: KeyboardEvent) => {
         if (event.key === 'Escape') setOpen(false)
      }
      document.addEventListener('mousedown', onPointerDown)
      document.addEventListener('keydown', onKeyDown)
      return () => {
         document.removeEventListener('mousedown', onPointerDown)
         document.removeEventListener('keydown', onKeyDown)
      }
   }, [open])

   const initials = (user?.name ?? user?.email ?? '?').trim().charAt(0)

   const logOut = async () => {
      setPending(true)
      try {
         const response = await fetch('/api/admin/auth/logout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{}',
            cache: 'no-store',
         })
         if (response.status === 200) globalThis.location.reload()
      } catch {
         /* A dead network must not leave the confirm button spinning, and it
            must not surface as an unhandled rejection either: the session is
            still live, the user is still on the page, and the only sensible
            recovery is to try again. */
      } finally {
         setPending(false)
      }
   }

   return (
      <div ref={containerRef} className="relative">
         <button
            type="button"
            onClick={() => {
               setOpen((v) => !v)
            }}
            aria-expanded={open}
            aria-haspopup="menu"
            aria-label={t('accountMenuAria')}
            className={cn(
               'hover:bg-secondary flex w-full items-center gap-2.5 rounded-sm py-2 transition-colors',
               collapsed ? 'justify-center px-0' : 'px-2'
            )}
         >
            <span className="bg-secondary text-secondary-foreground grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold">
               {initials}
            </span>
            {collapsed ? null : (
               <>
                  <span className="flex min-w-0 flex-1 flex-col text-start leading-tight">
                     <span className="truncate text-xs font-semibold">
                        {user?.name ?? t('panelTitle')}
                     </span>
                     <span className="text-muted-foreground truncate text-xs">
                        {user?.email ?? ''}
                     </span>
                  </span>
                  <ChevronLeft
                     className={cn(
                        'text-muted-foreground size-4 shrink-0 transition-transform',
                        open && '-rotate-90'
                     )}
                     aria-hidden
                  />
               </>
            )}
         </button>

         {open ? (
            <div
               role="menu"
               className={cn(
                  'bg-popover text-popover-foreground shadow-popover absolute bottom-full z-50 mb-2 overflow-hidden rounded-lg border border-border p-1',
                  /* Collapsed: the sidebar is 72px, so a menu pinned to
                     `inset-x-0` would be 56px wide and squeeze the three theme
                     buttons down to icons with nowhere to put their labels.
                     Anchor it to the sidebar's inner edge and give it a usable
                     width instead. */
                  collapsed ? 'start-0 w-56' : 'inset-x-0'
               )}
            >
               <Link
                  href="/"
                  target="_blank"
                  rel="noopener noreferrer"
                  role="menuitem"
                  className="hover:bg-secondary flex h-9 items-center gap-2 rounded-sm px-2.5 text-xs"
                  onClick={() => {
                     setOpen(false)
                  }}
               >
                  <ExternalLink className="size-4" aria-hidden />
                  {t('viewStore')}
               </Link>
               <div className="bg-border my-1 h-px" />
               <p className="text-muted-foreground px-2.5 py-1 text-xs">
                  {t('theme')}
               </p>
               <div className="grid grid-cols-3 gap-1 px-1 pb-1">
                  {[
                     { key: 'themeLight', value: 'light', Icon: Sun },
                     { key: 'themeDark', value: 'dark', Icon: Moon },
                     { key: 'themeSystem', value: 'system', Icon: Monitor },
                  ].map(({ key, value, Icon }) => (
                     <button
                        key={value}
                        type="button"
                        role="menuitemradio"
                        /* `theme`, not `resolvedTheme`: the latter is only
                           ever 'light' or 'dark', so choosing «سیستم» left
                           every option unchecked and the menu appeared to have
                           no selection at all. */
                        aria-checked={theme === value}
                        onClick={() => {
                           setTheme(value)
                        }}
                        /* `min-w-0` lets the label truncate instead of
                           forcing the column wider than its third. */
                        className={cn(
                           'flex min-w-0 flex-col items-center gap-1.5 rounded-sm px-1 py-2 text-xs transition-colors',
                           theme === value
                              ? 'bg-accent text-accent-foreground font-semibold'
                              : 'hover:bg-secondary text-muted-foreground'
                        )}
                     >
                        <Icon className="size-4 shrink-0" aria-hidden />
                        <span className="w-full truncate text-center">
                           {t(key as never)}
                        </span>
                     </button>
                  ))}
               </div>
               <div className="bg-border my-1 h-px" />
               <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                     setOpen(false)
                     setLogoutOpen(true)
                  }}
                  className="text-destructive hover:bg-destructive/10 flex h-9 w-full items-center gap-2 rounded-sm px-2.5 text-xs"
               >
                  <LogOut className="size-4" aria-hidden />
                  {t('logout')}
               </button>
            </div>
         ) : null}

         <ConfirmDialog
            open={logoutOpen}
            onOpenChange={setLogoutOpen}
            title={t('logoutConfirmTitle')}
            description={t('logoutConfirmDescription')}
            confirmLabel={t('logoutConfirmAction')}
            loading={pending}
            onConfirm={() => void logOut()}
         />
      </div>
   )
}

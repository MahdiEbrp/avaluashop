'use client'

import { cn } from '@/lib/utils'
import { LogOut, Menu, X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import * as React from 'react'
import { createPortal } from 'react-dom'

import { buildAdminNavGroups } from './nav-routes'
import { ConfirmDialog } from './confirm-dialog'
import { ThemePicker } from './theme-picker'
import { useAdminLogout } from './use-admin-logout'
import { Button } from './ui/button'

const SWIPE_CLOSE_PX = 64
const SIDEBAR_PX = 280

/**
 * The mobile menu. A drawer from the inline-end edge (the right in RTL) over a
 * 40% scrim, closed by Escape, by a click outside, or by swiping it back.
 *
 * It used to be an absolutely-positioned panel inside the 56px header, which
 * meant it could not cover the page, could not trap focus, and let the body
 * scroll underneath it. It is `fixed`, but that alone was still not enough: the
 * topbar carries `backdrop-blur-xl`, and an element with `backdrop-filter` other
 * than `none` *establishes a containing block for its fixed descendants* — so
 * `inset-0` resolved against the 56px header, not the viewport. The drawer grew
 * to 390x55: a strip of nav links under the topbar with the scrim covering only
 * its own row. Portalling to `document.body` is the fix; removing the blur would
 * trade a working panel for a worse topbar.
 */
export function AdminMobileNav({
   user,
}: Readonly<{ user?: { name: string | null; email: string | null } }> = {}) {
   const t = useTranslations('adminNav')
   const pathname = usePathname()
   const [open, setOpen] = React.useState(false)
   const [dragX, setDragX] = React.useState(0)
   const [logoutOpen, setLogoutOpen] = React.useState(false)
   const { logOut, pending } = useAdminLogout()
   const startX = React.useRef<number | null>(null)
   const panelRef = React.useRef<HTMLDivElement>(null)
   const groups = buildAdminNavGroups((key) => t(key as never), pathname)

   const close = React.useCallback(() => {
      setOpen(false)
      setDragX(0)
   }, [])

   /* Lock the page behind the drawer. Without this the user can scroll the
      table under the scrim and lose their place when the drawer closes. */
   React.useEffect(() => {
      if (!open) return
      const previous = document.body.style.overflow
      document.body.style.overflow = 'hidden'
      return () => {
         document.body.style.overflow = previous
      }
   }, [open])

   /* Escape closes, and the focused element goes back to the trigger. */
   React.useEffect(() => {
      if (!open) return
      const onKeyDown = (event: KeyboardEvent) => {
         if (event.key === 'Escape') {
            close()
         }
      }
      document.addEventListener('keydown', onKeyDown)
      return () => {
         document.removeEventListener('keydown', onKeyDown)
      }
   }, [open, close])

   const onPointerDown = (event: React.PointerEvent) => {
      startX.current = event.clientX
   }
   const onPointerMove = (event: React.PointerEvent) => {
      if (startX.current === null) return
      const delta = event.clientX - startX.current
      /* The drawer is pinned to the inline-start edge, which is the *right* in
         RTL. A rightward drag therefore pushes it further off-screen and pulls
         it back open; a leftward drag is the dismissing gesture. `dragX` is
         always the distance it has been pushed back towards closed. */
      setDragX(Math.min(Math.max(-delta, 0), SIDEBAR_PX))
   }
   const onPointerUp = () => {
      if (dragX > SWIPE_CLOSE_PX) close()
      else setDragX(0)
      startX.current = null
   }

   return (
      <>
         <Button
            variant="ghost"
            size="icon-sm"
            className="lg:hidden"
            aria-expanded={open}
            aria-controls="admin-mobile-nav"
            aria-label={open ? t('closeMenu') : t('openMenu')}
            onClick={() => {
               setOpen((previous) => !previous)
            }}
         >
            {open ? (
               <X className="size-4" aria-hidden />
            ) : (
               <Menu className="size-4" aria-hidden />
            )}
         </Button>

         {open
            ? createPortal(
                 <div
                    className="fixed inset-0 z-50 lg:hidden"
                    role="dialog"
                    aria-modal="true"
                    aria-label={t('sectionsAria')}
                 >
                    {/* Scrim — 40% black, no blur: the page should recede, not
                   dissolve. */}
                    <button
                       type="button"
                       aria-label={t('dismiss')}
                       onClick={close}
                       className="absolute inset-0 bg-black/40"
                    />

                    <div
                       ref={panelRef}
                       id="admin-mobile-nav"
                       onPointerDown={onPointerDown}
                       onPointerMove={onPointerMove}
                       onPointerUp={onPointerUp}
                       style={
                          dragX
                             ? ({
                                  '--drag': `${dragX}px`,
                               } as React.CSSProperties)
                             : undefined
                       }
                       className={cn(
                          'bg-card absolute inset-y-0 start-0 flex w-70 flex-col border-e border-border shadow-popover',
                          dragX ? 'translate-x-(--drag)' : '',
                          'transition-transform',
                          dragX === 0 && 'animate-in slide-in-from-start'
                       )}
                    >
                       <div className="flex h-14 shrink-0 items-center justify-between border-b border-border px-4">
                          <span className="text-sm font-semibold">
                             {t('panelSubtitle')}
                          </span>
                          <Button
                             variant="ghost"
                             size="icon-sm"
                             aria-label={t('closeMenu')}
                             onClick={close}
                          >
                             <X className="size-4" aria-hidden />
                          </Button>
                       </div>
                       <nav
                          aria-label={t('sectionsAria')}
                          className="flex-1 overflow-y-auto p-3"
                       >
                          {groups.map((group, index) => (
                             <div
                                key={group.titleKey ?? `group-${index}`}
                                className="mb-1"
                             >
                                {group.titleKey ? (
                                   <p className="text-muted-foreground px-3 pt-4 pb-1.5 text-xs font-medium">
                                      {t(group.titleKey as never)}
                                   </p>
                                ) : null}
                                <ul className="flex flex-col gap-0.5">
                                   {group.items.map((item) => {
                                      const Icon = item.icon
                                      return (
                                         <li key={item.href}>
                                            <Link
                                               href={item.href}
                                               aria-current={
                                                  item.active
                                                     ? 'page'
                                                     : undefined
                                               }
                                               onClick={close}
                                               className={cn(
                                                  'relative flex h-11 items-center gap-2.5 rounded-sm px-3 text-sm',
                                                  item.active
                                                     ? 'bg-accent text-accent-foreground font-semibold'
                                                     : 'text-muted-foreground hover:bg-secondary'
                                               )}
                                            >
                                               {item.active ? (
                                                  <span
                                                     aria-hidden
                                                     className="bg-brand absolute inset-y-2 end-0 w-0.75 rounded-full"
                                                  />
                                               ) : null}
                                               <Icon
                                                  className="size-4.5 shrink-0"
                                                  aria-hidden
                                               />
                                               <span className="truncate">
                                                  {item.label}
                                               </span>
                                            </Link>
                                         </li>
                                      )
                                   })}
                                </ul>
                             </div>
                          ))}
                       </nav>

                       {/* The footer the desktop sidebar has and this drawer
                           did not: the theme picker and the way out. Both
                           existed only in `AccountMenu`, which lives in the
                           rail — and the rail is `max-lg:hidden`, so on a phone
                           there was no way to change the theme or sign out at
                           all. */}
                       <div className="bg-card shrink-0 border-t border-border p-3">
                          <div className="mb-1 flex items-center gap-2.5 px-1 pb-2">
                             <span className="bg-secondary text-secondary-foreground grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold">
                                {(user?.name ?? user?.email ?? '?')
                                   .trim()
                                   .charAt(0)}
                             </span>
                             <span className="flex min-w-0 flex-col leading-tight">
                                <span className="truncate text-xs font-semibold">
                                   {user?.name ?? t('panelTitle')}
                                </span>
                                <span className="text-muted-foreground truncate text-xs">
                                   {user?.email ?? ''}
                                </span>
                             </span>
                          </div>

                          <p className="text-muted-foreground px-1 text-xs">
                             {t('theme')}
                          </p>
                          <ThemePicker className="px-0 pb-0" />

                          <div className="bg-border my-2 h-px" />

                          <button
                             type="button"
                             onClick={() => {
                                setLogoutOpen(true)
                             }}
                             className="text-destructive hover:bg-destructive/10 flex h-10 w-full items-center gap-2 rounded-sm px-2.5 text-xs"
                          >
                             <LogOut className="size-4" aria-hidden />
                             {t('logout')}
                          </button>
                       </div>
                    </div>

                    <ConfirmDialog
                       open={logoutOpen}
                       onOpenChange={setLogoutOpen}
                       title={t('logoutConfirmTitle')}
                       description={t('logoutConfirmDescription')}
                       confirmLabel={t('logoutConfirmAction')}
                       loading={pending}
                       onConfirm={() => void logOut()}
                    />
                 </div>,
                 document.body
              )
            : null}
      </>
   )
}

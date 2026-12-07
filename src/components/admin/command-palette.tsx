'use client'

import { cn } from '@/lib/utils'
import { CornerDownLeft, Search } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import * as React from 'react'

import { ADMIN_NAV_ROUTES } from './nav-routes'

interface CommandPaletteProps {
   open: boolean
   onOpenChange: (open: boolean) => void
}

interface PaletteItem {
   id: string
   label: string
   href: string
   hint?: string
}

/**
 * ⌘K / Ctrl+K quick navigation.
 *
 * Client-side and local on purpose: it jumps to pages, and to an order by id
 * when the query is a bare number. It never fetches, so it opens instantly and
 * cannot block a keystroke on the network.
 */
export function CommandPalette({ open, onOpenChange }: Readonly<CommandPaletteProps>) {
   const t = useTranslations('adminNav')
   const router = useRouter()
   const [query, setQuery] = React.useState('')
   const [active, setActive] = React.useState(0)
   const inputRef = React.useRef<HTMLInputElement>(null)

   /* Focus on open, and only on open. The query and the highlighted row are
      reset by remounting the palette (`key` in the shell), which is cheaper and
      clearer than clearing three pieces of state from an effect. */
   React.useEffect(() => {
      if (!open) return
      const frame = requestAnimationFrame(() => {
         inputRef.current?.focus()
      })
      return () => {
         cancelAnimationFrame(frame)
      }
   }, [open])

   const items = React.useMemo<PaletteItem[]>(() => {
      const pages: PaletteItem[] = ADMIN_NAV_ROUTES.map((route) => ({
         id: route.href,
         label: t(route.key as never),
         href: route.href,
      }))

      const trimmed = query.trim()
      if (!trimmed) return pages

      const matches = pages.filter((page) =>
         page.label.toLowerCase().includes(trimmed.toLowerCase())
      )

      /* A bare number is almost always an order id. The palette offers the
         detail page rather than guessing across every record type. */
      const numeric = trimmed.replace(/^#/, '')
      if (/^\d{1,12}$/.test(numeric)) {
         matches.unshift({
            id: `order-${numeric}`,
            label: `${t('orders')} #${numeric}`,
            href: `/admin/orders/${numeric}`,
            hint: t('commandOrders'),
         })
      }

      return matches
   }, [query, t])

   const go = React.useCallback(
      (item: PaletteItem | undefined) => {
         if (!item) return
         onOpenChange(false)
         router.push(item.href)
      },
      [onOpenChange, router]
   )

   const move = (delta: number) => {
      if (items.length === 0) return
      setActive((current) => (current + delta + items.length) % items.length)
   }

   const onKeyDown = (event: React.KeyboardEvent) => {
      switch (event.key) {
         case 'ArrowDown': {
            event.preventDefault()
            move(1)
            break
         }
         case 'ArrowUp': {
            event.preventDefault()
            move(-1)
            break
         }
         case 'Enter': {
            event.preventDefault()
            go(items[active])
            break
         }
         case 'Escape': {
            onOpenChange(false)
            break
         }
         default: {
            break
         }
      }
   }

   if (!open) return null

   return (
      <div className="fixed inset-0 z-70 flex items-start justify-center p-4 pt-[12vh]">
         <button
            type="button"
            aria-label={t('dismiss')}
            className="absolute inset-0 bg-black/40"
            onClick={() => {
               onOpenChange(false)
            }}
         />
         <div
            role="dialog"
            aria-modal="true"
            aria-label={t('commandOpen')}
            className="bg-popover text-popover-foreground shadow-popover relative w-full max-w-lg overflow-hidden rounded-lg border border-border"
         >
            <div className="flex h-12 items-center gap-2 border-b border-border px-4">
               <Search className="text-muted-foreground size-4 shrink-0" aria-hidden />
               <input
                  ref={inputRef}
                  value={query}
                  onChange={(event) => {
                     setQuery(event.target.value)
                     setActive(0)
                  }}
                  onKeyDown={onKeyDown}
                  placeholder={t('commandPlaceholder')}
                  className="placeholder:text-muted-foreground h-full flex-1 bg-transparent text-sm outline-none"
               />
               <kbd className="text-muted-foreground rounded-sm border border-border px-1.5 py-0.5 font-mono text-xs">
                  ESC
               </kbd>
            </div>

            <ul
               aria-label={t('commandPages')}
               className="max-h-80 overflow-y-auto p-1.5"
            >
               {items.length === 0 ? (
                  <li className="text-muted-foreground px-3 py-8 text-center text-xs">
                     {t('commandEmpty')}
                  </li>
               ) : (
                  items.map((item, index) => (
                     <li key={item.id}>
                        <button
                           type="button"
                           onMouseEnter={() => {
                              setActive(index)
                           }}
                           onClick={() => {
                              go(item)
                           }}
                           className={cn(
                              'flex h-10 w-full items-center gap-2 rounded-sm px-2.5 text-start text-xs',
                              index === active
                                 ? 'bg-accent text-accent-foreground'
                                 : 'text-foreground'
                           )}
                        >
                           {item.hint ? (
                              <span className="text-muted-foreground shrink-0 text-xs">
                                 {item.hint}
                              </span>
                           ) : null}
                           <span className="truncate">{item.label}</span>
                           {index === active ? (
                              <CornerDownLeft
                                 className="text-muted-foreground ms-auto size-3.5 shrink-0"
                                 aria-hidden
                              />
                           ) : null}
                        </button>
                     </li>
                  ))
               )}
            </ul>
         </div>
      </div>
   )
}

/** Pages the single-key shortcuts are allowed to fire from. */
const SHORTCUT_ROUTES: Record<string, string> = {
   o: '/admin/orders',
   p: '/admin/products',
}

/**
 * Installs ⌘K/Ctrl+K, `/`, `n`, and the `g`-prefixed pairs (`g o`, `g p`).
 * Returning the open state instead of a context keeps the provider dumb.
 */
export function useCommandPalette() {
   const [open, setOpen] = React.useState(false)
   const router = useRouter()
   const pendingG = React.useRef(false)

   React.useEffect(() => {
      const onKeyDown = (event: KeyboardEvent) => {
         const target = event.target as HTMLElement | null
         const typing =
            target?.tagName === 'INPUT' ||
            target?.tagName === 'TEXTAREA' ||
            target?.isContentEditable === true

         if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
            event.preventDefault()
            setOpen((previous) => !previous)
            return
         }

         if (typing) return

         const key = event.key.toLowerCase()

         if (pendingG.current) {
            pendingG.current = false
            const href = SHORTCUT_ROUTES[key]
            if (href) {
               event.preventDefault()
               router.push(href)
            }
            return
         }

         if (key === 'g') {
            pendingG.current = true
            return
         }

         if (event.key === '/') {
            event.preventDefault()
            setOpen(true)
         } else if (key === 'n') {
            event.preventDefault()
            router.push('/admin/products/new')
         }
      }

      document.addEventListener('keydown', onKeyDown)
      return () => {
         document.removeEventListener('keydown', onKeyDown)
      }
   }, [router])

   return { open, setOpen }
}

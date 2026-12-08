'use client'

import { AdminTopbar } from '@/components/admin/admin-topbar'
import {
   CommandPalette,
   useCommandPalette,
} from '@/components/admin/command-palette'
import { AdminPage } from '@/components/admin/shared/page-shell'
import * as React from 'react'

interface AdminShellProps {
   children: React.ReactNode
   sidebar: React.ReactNode
   user: { name: string | null; email: string | null }
}

/**
 * The frame: a fixed 248px sidebar (72px collapsed) and a scrolling content
 * column with a 56px top bar. Below `lg` the rail is hidden and the top bar's
 * `AdminMobileNav` is the navigation instead — a 248px column beside a 390px
 * viewport leaves too little for the content to be usable.
 *
 * It is a client component only because the ⌘K palette needs a key listener;
 * the sidebar itself is passed in from the server layout so its markup still
 * renders on the server.
 */
export function AdminShell({
   children,
   sidebar,
   user,
}: Readonly<AdminShellProps>) {
   const { open, setOpen } = useCommandPalette()

   return (
      /* `h-dvh` + `overflow-hidden`, not `min-h-dvh`: the shell owns the
         viewport, and the *content column* is the only scroll container. With
         `min-h-dvh` the sidebar was itself a scrolling element that grew past
         the viewport, so its bottom pinned group (account menu) slid out of
         reach and the collapse toggle drifted as the page grew. */
      <div
         className="bg-background flex h-dvh overflow-hidden"
         data-user-email={user.email ?? undefined}
      >
         {sidebar}
         <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
            <AdminTopbar
               user={user}
               onOpenSearch={() => {
                  setOpen(true)
               }}
            />
            {/* The one scroller. The stepper and the wizard's sticky bars
                inside it stick against this element, not the window.
                Horizontal padding lives here rather than in `AdminPage`:
                ten older pages never wrapped themselves in it, so their
                content ran flush into the sidebar and the viewport edge. */}
            {/* `AdminPage` wraps the children here rather than in each page.
                It used to be opt-in: three screens never wrapped themselves, so
                they had no `max-w`, no bottom spacing, and — on `/admin/products`
                — a second `py-6` on top of this `pt-6` that doubled the gap under
                the topbar and swallowed the `pb-12`. One place, one gutter. */}
            <main className="admin-scrollbar flex-1 overflow-y-auto px-4 pb-0 pt-6 sm:px-6 lg:px-8">
               <AdminPage>{children}</AdminPage>
            </main>
         </div>
         {/* Remount on each open so query/highlight reset without an effect. */}
         <CommandPalette
            key={String(open)}
            open={open}
            onOpenChange={setOpen}
         />
      </div>
   )
}

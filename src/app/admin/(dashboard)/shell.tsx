'use client'

import { AdminTopbar } from '@/components/admin/admin-topbar'
import { CommandPalette, useCommandPalette } from '@/components/admin/command-palette'
import * as React from 'react'

interface AdminShellProps {
   children: React.ReactNode
   sidebar: React.ReactNode
   user: { name?: string | null; email?: string | null }
}

/**
 * The frame: a fixed 248px sidebar (72px collapsed) and a scrolling content
 * column with a 56px top bar.
 *
 * It is a client component only because the ⌘K palette needs a key listener;
 * the sidebar itself is passed in from the server layout so its markup still
 * renders on the server.
 */
export function AdminShell({ children, sidebar, user }: Readonly<AdminShellProps>) {
   const { open, setOpen } = useCommandPalette()

   return (
      <div className="bg-background flex min-h-dvh" data-user-email={user.email ?? undefined}>
         {sidebar}
         <div className="flex min-w-0 flex-1 flex-col">
            <AdminTopbar onOpenSearch={() => {
                  setOpen(true)
               }} />
            <main className="flex-1 pt-6">{children}</main>
         </div>
         {/* Remount on each open so query/highlight reset without an effect. */}
         <CommandPalette key={String(open)} open={open} onOpenChange={setOpen} />
      </div>
   )
}

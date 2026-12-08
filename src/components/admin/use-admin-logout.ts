'use client'

import * as React from 'react'

/**
 * Signing out of the admin panel.
 *
 * Shared by the desktop account menu and the mobile drawer so the two cannot
 * disagree about the endpoint, the reload, or what happens when the network
 * dies. A `200` reloads, because the session cookie is gone and every server
 * component on the page was rendered for a signed-in operator; anything else
 * leaves the page exactly as it was — the session is still live, so there is
 * nothing to recover from and nowhere to go.
 */
export function useAdminLogout() {
   const [pending, setPending] = React.useState(false)

   const logOut = React.useCallback(async () => {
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
   }, [])

   return { logOut, pending }
}

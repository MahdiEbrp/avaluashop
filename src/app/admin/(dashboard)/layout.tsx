import { AdminSidebar } from '@/components/admin/admin-sidebar'
import { getSessionUserForLayout } from '@/components/admin/session-user'
import { verifyJWT } from '@/lib/jwt'
import prisma from '@/lib/prisma'
import { ADMIN_TOKEN_COOKIE, USER_TOKEN_COOKIE } from '@/lib/session'
import { isSessionRevoked } from '@/lib/session-store'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'

import { AdminShell } from './shell'

async function verifyAdminLayoutAccess(): Promise<{
   ok: boolean
   sub?: string
}> {
   const [headerStore, cookieStore] = await Promise.all([headers(), cookies()])

   /* The proxy always forwards both headers, so a role without an id means the
      request did not come through it and must fall through to the token path. */
   const proxiedSub = headerStore.get('x-user-id')
   if (headerStore.get('x-user-role') === 'admin' && proxiedSub) {
      return { ok: true, sub: proxiedSub }
   }

   const token =
      cookieStore.get(ADMIN_TOKEN_COOKIE)?.value ??
      cookieStore.get(USER_TOKEN_COOKIE)?.value
   if (!token) return { ok: false }

   try {
      const claims = await verifyJWT(token)
      if (!claims.sub || claims.role !== 'admin' || claims.type === 'refresh') {
         return { ok: false }
      }
      if (
         await isSessionRevoked({
            sub: claims.sub,
            role: 'admin',
            jti: claims.jti,
            iat: claims.iat,
         })
      ) {
         return { ok: false }
      }
      return { ok: true, sub: claims.sub }
   } catch {
      return { ok: false }
   }
}

export default async function DashboardLayout({
   children,
}: Readonly<{
   children: React.ReactNode
}>) {
   const access = await verifyAdminLayoutAccess()

   if (!access.ok) {
      redirect('/admin/login')
   }

   /* A profile failure must not blank the panel: the name is decoration and
      the shell is what the operator came for. */
   const [user, pendingOrders] = await Promise.all([
      getSessionUserForLayout(access.sub),
      /* The count behind the sidebar pill. It lived in the sidebar's props with
         a `= 0` default and nothing ever passed it, so the badge could not
         appear however many orders were waiting. Counted here, in the layout
         that already runs on every admin page, rather than in each screen.
         A failure is not worth failing the shell over: the pill is a hint. */
      prisma.order
         .count({ where: { status: 'PendingPayment' } })
         .catch(() => 0),
   ])

   return (
      <AdminShell
         user={user}
         sidebar={<AdminSidebar user={user} pendingOrders={pendingOrders} />}
      >
         {children}
      </AdminShell>
   )
}

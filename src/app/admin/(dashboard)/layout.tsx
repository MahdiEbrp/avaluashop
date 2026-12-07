import { AdminSidebar } from '@/components/admin/admin-sidebar'
import { getSessionUserForLayout } from '@/components/admin/session-user'
import { verifyJWT } from '@/lib/jwt'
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
   const user = await getSessionUserForLayout(access.sub)

   return (
      <AdminShell
         user={user}
         sidebar={
            <AdminSidebar
               user={user}
            />
         }
      >
         {children}
      </AdminShell>
   )
}

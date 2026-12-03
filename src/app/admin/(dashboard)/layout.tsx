import Navbar from '@/components/admin/navbar'
import { verifyJWT } from '@/lib/jwt'
import { ADMIN_TOKEN_COOKIE, USER_TOKEN_COOKIE } from '@/lib/session'
import { isSessionRevoked } from '@/lib/session-store'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'

async function verifyAdminLayoutAccess(): Promise<boolean> {
   const [headerStore, cookieStore] = await Promise.all([headers(), cookies()])

   if (
      headerStore.get('x-user-role') === 'admin' &&
      Boolean(headerStore.get('x-user-id'))
   ) {
      return true
   }

   const token =
      cookieStore.get(ADMIN_TOKEN_COOKIE)?.value ??
      cookieStore.get(USER_TOKEN_COOKIE)?.value
   if (!token) return false

   try {
      const claims = await verifyJWT(token)
      if (!claims.sub || claims.role !== 'admin' || claims.type === 'refresh') {
         return false
      }
      if (
         await isSessionRevoked({
            sub: claims.sub,
            role: 'admin',
            jti: claims.jti,
            iat: claims.iat,
         })
      ) {
         return false
      }
      return true
   } catch {
      return false
   }
}

export default async function DashboardLayout({
   children,
}: Readonly<{
   children: React.ReactNode
}>) {
   if (!(await verifyAdminLayoutAccess())) {
      redirect('/admin/login')
   }

   return (
      <>
         <Navbar />
         <div className="mx-auto w-full max-w-400 px-4 sm:px-6 md:px-10 lg:px-14 xl:px-20 2xl:px-24">
            {children}
         </div>
      </>
   )
}

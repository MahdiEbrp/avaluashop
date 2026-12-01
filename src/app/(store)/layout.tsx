import Footer from '@/components/native/Footer'
import Header from '@/components/native/nav/parent'
import { requireInstallation } from '@/lib/install-guard'

/**
 * Every storefront page is wrapped here, so this single guard makes a
 * not-yet-installed deployment unreachable on the storefront: the visitor is
 * sent to `/install`. It runs against the database on the server, which is why
 * no cookie or header can be used to bypass it.
 */
export default async function DashboardLayout({
   children,
}: Readonly<{
   children: React.ReactNode
}>) {
   await requireInstallation()

   return (
      <>
         <Header />
         <div className="px-5.5 md:px-16 lg:px-24 xl:px-32 2xl:px-48">
            {children}
         </div>
         <Footer />
      </>
   )
}

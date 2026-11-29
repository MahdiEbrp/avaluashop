import prisma from '@/lib/prisma'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'

import { AddressForm } from './components/address-form'

export const dynamic = 'force-dynamic'

/**
 * Address editor.
 *
 * `/profile/addresses/new` is the create form; any other id is only rendered
 * when the signed-in customer owns it. The read used to be
 * `findUnique({ where: { id } })`, which let one customer open — and then
 * overwrite — another customer's address by editing the URL. The proxy
 * guarantees an authenticated visitor here and stamps the verified id; using it
 * in the query means an id that belongs to somebody else is simply "not found".
 */
export default async function AddressPage({
   params,
}: Readonly<{
   params: Promise<{ addressId: string }>
}>) {
   const { addressId } = await params

   if (addressId === 'new') {
      return (
         <div className="flex-col">
            <div className="flex-1 space-y-4 p-8 pt-6">
               <AddressForm initialData={null} />
            </div>
         </div>
      )
   }

   const requestHeaders = await headers()
   const userId = requestHeaders.get('x-user-id')
   /* The proxy stamps the owner on every authenticated request; a request
      without it is not signed in, and an address is not a public resource. */
   /* v8 ignore next */
   if (!userId) notFound()

   const address = await prisma.address.findFirst({
      where: {
         id: addressId,
         userId,
      },
      select: {
         id: true,
         country: true,
         address: true,
         city: true,
         phone: true,
         postalCode: true,
      },
   })

   if (!address) notFound()

   return (
      <div className="flex-col">
         <div className="flex-1 space-y-4 p-8 pt-6">
            <AddressForm initialData={address} />
         </div>
      </div>
   )
}

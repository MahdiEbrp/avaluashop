'use client'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Loader } from '@/components/ui/loader'
import { useAuthenticated } from '@/hooks/useAuthentication'
import { PlusIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'

import { UserCombobox } from '../components/switcher'
import type { AddressColumn } from './components/table'
import { AddressTable } from './components/table'

export default function AddressesPage() {
   const t = useTranslations('profile')
   const { authenticated } = useAuthenticated()
   const [addresses, setAddresses] = useState(null)
   const pathname = usePathname()

   useEffect(() => {
      async function getOrder() {
         try {
            const response = await fetch(`/api/addresses`, {
               cache: 'no-store',
            })

            const json = await response.json()
            setAddresses(json)
         } catch (error) {
            console.error({ error })
         }
      }

      if (authenticated) void getOrder()
   }, [authenticated])

   return (
      <div className="flex-col">
         <div className="flex-1 ">
            <div className="flex items-center justify-between">
               <UserCombobox initialValue={pathname} />
               <Button asChild>
                  <Link href="/profile/addresses/new">
                     <PlusIcon className="me-2 h-4" /> {t('addNewAddress')}
                  </Link>
               </Button>
            </div>
            {addresses ? (
               <AddressSection addresses={addresses} />
            ) : (
               <Card className="my-2">
                  <CardContent>
                     <div className="h-[20vh]">
                        <div className="h-full my-4 flex items-center justify-center">
                           <Loader />
                        </div>
                     </div>
                  </CardContent>
               </Card>
            )}
         </div>
      </div>
   )
}

interface AddressRow {
   id: string
   city: string
   address: string
   phone: string
   postalCode: string
}

function AddressSection({ addresses }: Readonly<{ addresses: AddressRow[] }>) {
   const formattedAddresses: AddressColumn[] = addresses.map(
      (address: AddressRow) => ({
         id: address.id,
         city: address.city,
         address: address.address,
         phone: address.phone,
         postal: address.postalCode,
      })
   )

   return <AddressTable data={formattedAddresses} />
}

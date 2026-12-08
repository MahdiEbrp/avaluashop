'use client'

import { Button } from '@/components/ui/button'
import { DataTable } from '@/components/ui/data-table'
import type { TableFeatures } from '@/lib/table-features'
import messages from '@/message/fa.json'
import { type ColumnDef } from '@tanstack/react-table'
import { EditIcon } from 'lucide-react'
import { createTranslator } from 'next-intl'
import Link from 'next/link'

export interface AddressColumn {
   id: string
   address: string
   city: string
   phone: string
   postal: string
}

const profileT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'profile',
})

export const columns: ColumnDef<TableFeatures, AddressColumn>[] = [
   {
      accessorKey: 'city',
      header: profileT('colCity'),
   },
   {
      accessorKey: 'address',
      header: profileT('colAddress'),
   },
   {
      accessorKey: 'phone',
      header: profileT('colPhone'),
   },
   {
      accessorKey: 'postal',
      header: profileT('colPostal'),
   },
   {
      id: 'actions',
      cell: ({ row }) => (
         <Button size="icon" variant="outline" asChild>
            <Link href={`/profile/addresses/${row.original.id}`}>
               <EditIcon className="h-4" />
            </Link>
         </Button>
      ),
   },
]

interface AddressTableProps {
   data: AddressColumn[]
}

export const AddressTable: React.FC<AddressTableProps> = ({ data }) => {
   return <DataTable searchKey="products" columns={columns} data={data} />
}

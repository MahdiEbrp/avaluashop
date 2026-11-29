'use client'

import { Badge } from '@/components/admin/ui/badge'
import { DataTable } from '@/components/admin/ui/data-table'
import type { TableFeatures } from '@/lib/table-features'
import messages from '@/message/fa.json'
import { type ColumnDef } from '@tanstack/react-table'
import { EditIcon, LinkIcon } from 'lucide-react'
import { createTranslator } from 'next-intl'
import Link from 'next/link'

export interface UserColumn {
   id: string
   name: string
   email: string
   phone: string
   orders: number
}

const usersT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminUsers',
})

export const columns: ColumnDef<TableFeatures, UserColumn>[] = [
   {
      accessorKey: 'name',
      header: usersT('colName'),
      cell: ({ row }) => (
         <Link href={`/admin/users/${row.original.id}`}>
            <p>{row.original.name}</p>
         </Link>
      ),
   },
   {
      accessorKey: 'email',
      header: usersT('colEmail'),
   },
   {
      accessorKey: 'phone',
      header: usersT('colPhone'),
   },
   {
      accessorKey: 'orders',
      header: usersT('colOrders'),
      cell: ({ row }) => (
         <Link href={`/admin/orders?userId=${row.original.id}`}>
            <Badge className="items-center flex gap-1 w-min">
               <LinkIcon className="h-3" />
               <p className="shrink-0">
                  {usersT('ordersBadge', {
                     count: new Intl.NumberFormat('fa-IR').format(
                        row.original.orders
                     ),
                  })}
               </p>
            </Badge>
         </Link>
      ),
   },
   {
      id: 'actions',
      cell: ({ row }) => (
         <Link href={`/admin/users/${row.original.id}`}>
            <Badge className="items-center flex gap-1 w-min">
               <EditIcon className="h-3 p-0" />
               <p>{usersT('edit')}</p>
            </Badge>
         </Link>
      ),
   },
]

interface UsersTableProps {
   data: UserColumn[]
}

export const UsersTable: React.FC<UsersTableProps> = ({ data }) => {
   return <DataTable searchKey="name" columns={columns} data={data} />
}

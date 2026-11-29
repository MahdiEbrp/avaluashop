'use client'

import { Button } from '@/components/admin/ui/button'
import type { TableFeatures } from '@/lib/table-features'
import messages from '@/message/fa.json'
import { type ColumnDef } from '@tanstack/react-table'
import { CheckIcon, EditIcon, XIcon } from 'lucide-react'
import { createTranslator } from 'next-intl'
import Link from 'next/link'

export interface PaymentColumn {
   id: string
   number: string
   isSuccessful: boolean
   payable: string
   status: string
   createdAt: string
}

const paymentsT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminPayments',
})

export const columns: ColumnDef<TableFeatures, PaymentColumn>[] = [
   {
      accessorKey: 'number',
      header: paymentsT('colNumber'),
   },
   {
      accessorKey: 'date',
      header: paymentsT('colDate'),
   },
   {
      accessorKey: 'payable',
      header: paymentsT('colAmount'),
   },
   {
      accessorKey: 'isSuccessful',
      header: paymentsT('colSuccessful'),
      cell: (props) => {
         return props.cell.getValue() ? <CheckIcon /> : <XIcon />
      },
   },
   {
      id: 'actions',
      cell: ({ row }) => (
         <Link href={`/admin/payments/${row.original.id}`}>
            <Button size="icon" variant="outline">
               <EditIcon className="h-4" />
            </Button>
         </Link>
      ),
   },
]

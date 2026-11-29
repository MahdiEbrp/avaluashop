'use client'

import { Button } from '@/components/admin/ui/button'
import { DataTable } from '@/components/admin/ui/data-table'
import type { TableFeatures } from '@/lib/table-features'
import messages from '@/message/fa.json'
import { type ColumnDef } from '@tanstack/react-table'
import { CheckIcon, EditIcon, XIcon } from 'lucide-react'
import { createTranslator } from 'next-intl'
import Link from 'next/link'

interface ProductsTableProps {
   data: ProductColumn[]
}

export const ProductsTable: React.FC<ProductsTableProps> = ({ data }) => {
   return <DataTable searchKey="title" columns={columns} data={data} />
}

export interface ProductColumn {
   id: string
   title: string
   price: string
   discount: string
   category: string
   sales: number
   stock: number
   isAvailable: boolean
}

const productsT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminProducts',
})

export const columns: ColumnDef<TableFeatures, ProductColumn>[] = [
   {
      accessorKey: 'title',
      header: productsT('colTitle'),
   },
   {
      accessorKey: 'price',
      header: productsT('colPrice'),
   },
   {
      accessorKey: 'discount',
      header: productsT('colDiscount'),
   },
   {
      accessorKey: 'category',
      header: productsT('colCategory'),
   },
   {
      accessorKey: 'stock',
      header: productsT('colStock'),
   },
   {
      accessorKey: 'sales',
      header: productsT('colSales'),
   },
   {
      accessorKey: 'isAvailable',
      header: productsT('colAvailability'),
      cell: (props) => (props.cell.getValue() ? <CheckIcon /> : <XIcon />),
   },
   {
      id: 'actions',
      cell: ({ row }) => (
         <Link href={`/admin/products/${row.original.id}`}>
            <Button size="icon" variant="outline">
               <EditIcon className="h-4" />
            </Button>
         </Link>
      ),
   },
]

'use client'

import { Button } from '@/components/admin/ui/button'
import { DataTable } from '@/components/admin/ui/data-table'
import type { TableFeatures } from '@/lib/table-features'
import messages from '@/message/fa.json'
import { type ColumnDef } from '@tanstack/react-table'
import { EditIcon } from 'lucide-react'
import { createTranslator } from 'next-intl'
import Link from 'next/link'

export interface BrandColumn {
   id: string
   title: string
   products: number
}

const brandsT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminBrands',
})

export const columns: ColumnDef<TableFeatures, BrandColumn>[] = [
   {
      accessorKey: 'title',
      header: brandsT('colTitle'),
   },
   {
      accessorKey: 'products',
      header: brandsT('colProducts'),
   },
   {
      id: 'actions',
      cell: ({ row }) => (
         <Link href={`/admin/brands/${row.original.id}`}>
            <Button size="icon" variant="outline">
               <EditIcon className="h-4" />
            </Button>
         </Link>
      ),
   },
]

interface BrandsClientProps {
   data: BrandColumn[]
}

export const BrandsClient: React.FC<BrandsClientProps> = ({ data }) => {
   return <DataTable searchKey="title" columns={columns} data={data} />
}

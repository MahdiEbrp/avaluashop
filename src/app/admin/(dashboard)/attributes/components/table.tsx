'use client'

import { Badge } from '@/components/admin/ui/badge'
import { Button } from '@/components/admin/ui/button'
import {
   Table,
   TableBody,
   TableCell,
   TableHead,
   TableHeader,
   TableRow,
} from '@/components/admin/ui/table'
import { hasOptions } from '@/lib/admin/attributes'
import messages from '@/message/fa.json'
import { PencilIcon, SearchXIcon, SlidersHorizontalIcon } from 'lucide-react'
import { createTranslator } from 'next-intl'
import Link from 'next/link'

export interface AttributeColumn {
   id: string
   name: string
   key: string
   type: string
   unit: string | null
   groupName: string | null
   options: number
   products: number
   isActive: boolean
   isRequired: boolean
}

const t = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminAttributes',
})

const nf = new Intl.NumberFormat('fa-IR')

const TYPE_KEYS = {
   TEXT: 'typeTEXT',
   NUMBER: 'typeNUMBER',
   BOOLEAN: 'typeBOOLEAN',
   SINGLE_SELECT: 'typeSINGLE_SELECT',
   MULTI_SELECT: 'typeMULTI_SELECT',
   COLOR: 'typeCOLOR',
   DATE: 'typeDATE',
} as const satisfies Record<string, string>

function EmptyState({
   hasActiveFilters,
}: Readonly<{ hasActiveFilters: boolean }>) {
   if (!hasActiveFilters) {
      return (
         <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card/40 px-6 py-12 text-center">
            <span className="grid size-11 place-items-center rounded-full bg-muted text-muted-foreground">
               <SlidersHorizontalIcon className="size-5" aria-hidden="true" />
            </span>
            <div className="space-y-1">
               <p className="text-sm font-semibold text-foreground">
                  {t('emptyTitle')}
               </p>
               <p className="text-xs text-muted-foreground">
                  {t('emptyDescription')}
               </p>
            </div>
            <Button asChild size="sm">
               <Link href="/admin/attributes/new">{t('addNew')}</Link>
            </Button>
         </div>
      )
   }

   return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card/40 px-6 py-12 text-center">
         <span className="grid size-11 place-items-center rounded-full bg-muted text-muted-foreground">
            <SearchXIcon className="size-5" aria-hidden="true" />
         </span>
         <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">
               {t('noMatchesTitle')}
            </p>
            <p className="text-xs text-muted-foreground">
               {t('noMatchesDescription')}
            </p>
         </div>
         <Button asChild size="sm" variant="outline">
            <Link href="/admin/attributes">{t('emptyClear')}</Link>
         </Button>
      </div>
   )
}

interface AttributeTableProps {
   data: AttributeColumn[]
   hasActiveFilters?: boolean
}

export function AttributeTable({
   data,
   hasActiveFilters = false,
}: Readonly<AttributeTableProps>) {
   if (data.length === 0) {
      return <EmptyState hasActiveFilters={hasActiveFilters} />
   }

   return (
      <div className="overflow-hidden rounded-xl border border-border bg-card">
         <Table>
            <TableHeader>
               <TableRow>
                  <TableHead>{t('colName')}</TableHead>
                  <TableHead>{t('colType')}</TableHead>
                  <TableHead>{t('colGroup')}</TableHead>
                  <TableHead>{t('colOptions')}</TableHead>
                  <TableHead>{t('colUsage')}</TableHead>
                  <TableHead>{t('colStatus')}</TableHead>
                  <TableHead className="w-16">
                     <span className="sr-only">{t('colActions')}</span>
                  </TableHead>
               </TableRow>
            </TableHeader>
            <TableBody>
               {data.map((attribute) => (
                  <TableRow key={attribute.id}>
                     <TableCell>
                        <div className="flex flex-col">
                           <span className="text-sm font-medium text-foreground">
                              {attribute.name}
                           </span>
                           {/* The key is the immutable machine name; it is
                              shown small because it is a reference, not a
                              label. */}
                           <span
                              dir="ltr"
                              className="text-2xs text-muted-foreground"
                           >
                              {attribute.key}
                           </span>
                        </div>
                     </TableCell>
                     <TableCell className="text-xs text-muted-foreground">
                        {t(TYPE_KEYS[attribute.type as keyof typeof TYPE_KEYS] ?? 'typeTEXT')}
                        {attribute.unit ? ` (${attribute.unit})` : null}
                     </TableCell>
                     <TableCell className="text-xs text-muted-foreground">
                        {attribute.groupName ?? t('noGroup')}
                     </TableCell>
                     <TableCell className="text-xs tabular-nums text-muted-foreground">
                        {hasOptions(attribute.type)
                           ? nf.format(attribute.options)
                           : '—'}
                     </TableCell>
                     <TableCell className="text-xs tabular-nums text-muted-foreground">
                        {t('usageProducts', {
                           count: nf.format(attribute.products),
                        })}
                     </TableCell>
                     <TableCell>
                        <div className="flex flex-wrap gap-1">
                           {attribute.isActive ? (
                              <Badge tone="success">
                                 {t('statusActive')}
                              </Badge>
                           ) : (
                              <Badge tone="outline">
                                 {t('statusArchived')}
                              </Badge>
                           )}
                           {attribute.isRequired ? (
                              <Badge tone="outline">
                                 {t('statusRequired')}
                              </Badge>
                           ) : null}
                        </div>
                     </TableCell>
                     <TableCell>
                        <Button
                           size="icon"
                           variant="ghost"
                           className="text-muted-foreground hover:text-foreground"
                           asChild
                        >
                           <Link
                              href={`/admin/attributes/${attribute.id}`}
                              aria-label={t('actionsEdit')}
                              title={t('actionsEdit')}
                           >
                              <PencilIcon
                                 className="h-4 w-4"
                                 aria-hidden="true"
                              />
                           </Link>
                        </Button>
                     </TableCell>
                  </TableRow>
               ))}
            </TableBody>
         </Table>
      </div>
   )
}

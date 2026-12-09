import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { AdminStats } from '@/components/admin/shared/stats'
import { Button } from '@/components/admin/ui/button'
import {
   ATTRIBUTES_PAGE_SIZE,
   type AttributesSearchParams,
   buildAttributeWhere,
   buildAttributesPageUrl,
   getAttributeOrderBy,
   hasActiveAttributeFilters,
   parseAttributesQuery,
} from '@/lib/admin/attributes'
import { ATTRIBUTE_TYPES } from '@/lib/attributes'
import prisma from '@/lib/prisma'
import { getTranslations } from 'next-intl/server'
import {
   ListOrderedIcon,
   PlusIcon,
   ShapesIcon,
   SlidersHorizontalIcon,
} from 'lucide-react'
import Link from 'next/link'

import { AttributeFilters } from './components/filters'
import { type AttributeColumn, AttributeTable } from './components/table'

export const dynamic = 'force-dynamic'

export default async function AttributesPage({
   searchParams,
}: Readonly<{
   searchParams?: Promise<AttributesSearchParams>
}> = {}) {
   const params = (await searchParams) ?? {}
   const query = parseAttributesQuery(params, ATTRIBUTE_TYPES)
   const t = await getTranslations('adminAttributes')
   const where = buildAttributeWhere(query)

   const [
      totalAttributes,
      activeAttributes,
      requiredAttributes,
      archivedAttributes,
      filteredCount,
      attributes,
      groups,
   ] = await Promise.all([
      prisma.attributeDefinition.count(),
      prisma.attributeDefinition.count({ where: { isActive: true } }),
      prisma.attributeDefinition.count({ where: { isRequired: true } }),
      prisma.attributeDefinition.count({ where: { isActive: false } }),
      prisma.attributeDefinition.count({ where }),
      prisma.attributeDefinition.findMany({
         where,
         select: {
            id: true,
            name: true,
            key: true,
            type: true,
            unit: true,
            isActive: true,
            isRequired: true,
            group: { select: { id: true, name: true } },
            _count: {
               select: { options: true, values: true },
            },
         },
         skip: (query.page - 1) * ATTRIBUTES_PAGE_SIZE,
         take: ATTRIBUTES_PAGE_SIZE,
         orderBy: getAttributeOrderBy(query.sort),
      }),
      /* The filter needs every group, not just the ones on this page. */
      prisma.attributeGroup.findMany({
         select: { id: true, name: true },
         orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
   ])

   const totalPages = Math.max(1, Math.ceil(filteredCount / ATTRIBUTES_PAGE_SIZE))
   const nf = new Intl.NumberFormat('fa-IR')

   const columns: AttributeColumn[] = attributes.map((attribute) => ({
      id: attribute.id,
      name: attribute.name,
      key: attribute.key,
      type: attribute.type,
      unit: attribute.unit,
      groupName: attribute.group?.name ?? null,
      options: attribute._count.options,
      products: attribute._count.values,
      isActive: attribute.isActive,
      isRequired: attribute.isRequired,
   }))

   return (
      <div className="space-y-4 py-5 sm:py-6">
         <AdminPageHeader
            title={t('pageTitle')}
            description={t('pageDescription')}
            actions={
               <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" asChild>
                     <Link href="/admin/attributes/groups">
                        <ShapesIcon className="me-2 h-4 w-4" aria-hidden="true" />
                        {t('manageGroups')}
                     </Link>
                  </Button>
                  <Button type="button" asChild>
                     <Link href="/admin/attributes/new">
                        <PlusIcon className="me-2 h-4 w-4" aria-hidden="true" />
                        {t('addNew')}
                     </Link>
                  </Button>
               </div>
            }
         />

         <AdminStats
            items={[
               {
                  id: 'total',
                  label: t('statsTotal'),
                  value: nf.format(totalAttributes),
                  icon: SlidersHorizontalIcon,
               },
               {
                  id: 'active',
                  label: t('statsActive'),
                  value: nf.format(activeAttributes),
                  tone: 'success',
                  icon: ListOrderedIcon,
               },
               {
                  id: 'required',
                  label: t('statsRequired'),
                  value: nf.format(requiredAttributes),
                  icon: ShapesIcon,
               },
               {
                  id: 'archived',
                  label: t('statsArchived'),
                  value: nf.format(archivedAttributes),
                  tone: archivedAttributes > 0 ? 'warning' : 'default',
                  icon: SlidersHorizontalIcon,
               },
            ]}
         />

         <AttributeFilters groups={groups} />

         <AttributeTable
            data={columns}
            hasActiveFilters={hasActiveAttributeFilters(query)}
         />

         {filteredCount > 0 ? (
            <div className="flex items-center justify-between text-sm">
               <span className="text-muted-foreground">
                  {t('pageOf', {
                     page: nf.format(query.page),
                     total: nf.format(totalPages),
                  })}
               </span>
               <div className="flex gap-2">
                  {query.page > 1 ? (
                     <Link
                        className="rounded-lg border border-border px-3 py-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        href={buildAttributesPageUrl(query, {
                           page: query.page - 1,
                        })}
                     >
                        {t('previousPage')}
                     </Link>
                  ) : null}
                  {query.page < totalPages ? (
                     <Link
                        className="rounded-lg border border-border px-3 py-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        href={buildAttributesPageUrl(query, {
                           page: query.page + 1,
                        })}
                     >
                        {t('nextPage')}
                     </Link>
                  ) : null}
               </div>
            </div>
         ) : null}
      </div>
   )
}

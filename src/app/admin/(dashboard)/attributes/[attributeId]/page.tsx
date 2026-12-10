import { AttributeCategoriesPicker } from '@/components/admin/attribute-categories-picker'
import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { buildCategoryPaths } from '@/lib/category-tree'
import prisma from '@/lib/prisma'
import { getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'

import { AttributeForm } from '../components/attribute-form'

export const dynamic = 'force-dynamic'

const AttributePage = async ({
   params,
}: {
   params: Promise<{ attributeId: string }>
}) => {
   const { attributeId } = await params
   const t = await getTranslations('adminAttributes')

   const [attribute, groups, categories, categoryLinks] = await Promise.all([
      prisma.attributeDefinition.findUnique({
         where: { id: attributeId },
         select: {
            id: true,
            name: true,
            key: true,
            type: true,
            unit: true,
            groupId: true,
            isFilterable: true,
            isRequired: true,
            showOnProductPage: true,
            isActive: true,
            options: {
               orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
               select: {
                  id: true,
                  label: true,
                  value: true,
                  colorCode: true,
                  _count: { select: { values: true } },
               },
            },
            _count: { select: { values: true } },
         },
      }),
      prisma.attributeGroup.findMany({
         select: { id: true, name: true },
         orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
      prisma.category.findMany({
         select: { id: true, title: true, parentId: true },
         orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
      }),
      prisma.categoryAttribute.findMany({
         where: { attributeId },
         select: { categoryId: true },
      }),
   ])

   if (!attribute) notFound()

   /* The picker lists every category by full path; two «لوازم جانبی» under
      different parents must not look identical. */
   const paths = buildCategoryPaths(categories)

   return (
      <div className="space-y-4 py-5 sm:py-6">
         <AdminPageHeader
            title={t('editTitle')}
            description={t('editDesc')}
            backHref="/admin/attributes"
            backLabel={t('backToAttributes')}
         />
         <AttributeForm
            groups={groups}
            initialData={{
               id: attribute.id,
               name: attribute.name,
               key: attribute.key,
               type: attribute.type,
               unit: attribute.unit ?? '',
               groupId: attribute.groupId,
               isFilterable: attribute.isFilterable,
               isRequired: attribute.isRequired,
               showOnProductPage: attribute.showOnProductPage,
               isActive: attribute.isActive,
               usage: attribute._count.values,
               options: attribute.options.map((option) => ({
                  id: option.id,
                  label: option.label,
                  value: option.value,
                  colorCode: option.colorCode,
                  usage: option._count.values,
               })),
            }}
         />
         <AttributeCategoriesPicker
            attributeId={attribute.id}
            categories={categories.map((category) => ({
               id: category.id,
               title: category.title,
               /* Every row comes from the same `categories` list the path
                  map was built from, so the lookup always hits; the fallback
                  keeps the picker renderable for a caller that passes a wider
                  list than it mapped. */
               /* v8 ignore next */
               path: paths.get(category.id) ?? category.title,
            }))}
            initial={categoryLinks.map((link) => link.categoryId)}
         />
      </div>
   )
}

export default AttributePage

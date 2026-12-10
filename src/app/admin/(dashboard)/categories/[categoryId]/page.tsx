import { CategoryAttributesEditor } from '@/components/admin/category-attributes-editor'
import prisma from '@/lib/prisma'
import { notFound } from 'next/navigation'
import { buildCategoryTree, type FlatCategory } from '@/lib/category-tree'

import { CategoryForm } from './components/category-form'

export const dynamic = 'force-dynamic'

const CategoryPage = async ({
   params,
}: {
   params: Promise<{ categoryId: string }>
}) => {
   const { categoryId } = await params

   const [category, categories, attributes, links] = await Promise.all([
      prisma.category.findUnique({
         where: { id: categoryId },
      }),
      prisma.category.findMany({
         select: {
            id: true,
            title: true,
            description: true,
            image: true,
            parentId: true,
            sortOrder: true,
            isActive: true,
            _count: { select: { products: true } },
         },
         orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
      }),
      /* Every active definition is offered by the picker; one attribute can be
         linked to many categories, so the list is not narrowed by category. */
      prisma.attributeDefinition.findMany({
         where: { isActive: true },
         select: {
            id: true,
            name: true,
            type: true,
            group: { select: { name: true } },
         },
         orderBy: [{ name: 'asc' }],
      }),
      prisma.categoryAttribute.findMany({
         where: { categoryId },
         select: { attributeId: true, isRequired: true, sortOrder: true },
         orderBy: [{ sortOrder: 'asc' }],
      }),
   ])

   if (!category) notFound()

   const flat: FlatCategory[] = categories.map((item) => ({
      id: item.id,
      title: item.title,
      description: item.description,
      image: item.image,
      parentId: item.parentId,
      sortOrder: item.sortOrder,
      isActive: item.isActive,
      productCount: item._count.products,
   }))
   const tree = buildCategoryTree(flat)

   return (
      <div className="flex-col">
         <div className="flex-1 space-y-5 pb-12">
            <CategoryForm initialData={category} tree={tree} />
            <CategoryAttributesEditor
               categoryId={category.id}
               available={attributes.map((attribute) => ({
                  id: attribute.id,
                  name: attribute.name,
                  type: attribute.type,
                  groupName: attribute.group?.name ?? null,
               }))}
               initial={links.map((link) => ({
                  attributeId: link.attributeId,
                  isRequired: link.isRequired,
               }))}
            />
         </div>
      </div>
   )
}

export default CategoryPage

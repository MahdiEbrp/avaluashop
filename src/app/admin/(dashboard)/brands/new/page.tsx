import { BrandForm } from '../[brandId]/components/brand-form'

export const dynamic = 'force-dynamic'

export default function NewBrandPage() {
   return (
      <div className="flex-col">
         <div className="flex-1 space-y-4 p-8 pt-6">
            <BrandForm initialData={null} />
         </div>
      </div>
   )
}

'use client'

import { FiltersCard } from '@/components/admin/filters-card'
import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import { useSyncedState } from '@/hooks/use-synced-state'
import { useTranslations } from 'next-intl'
import { useRouter, useSearchParams } from 'next/navigation'

export function BannerFilters({
   categories,
}: Readonly<{ categories: { id: string; title: string }[] }>) {
   const t = useTranslations('adminBanners')
   const router = useRouter()
   const params = useSearchParams()
   const q = params.get('q') ?? ''
   const [query, setQuery] = useSyncedState(q)
   const status = params.get('status') ?? ''
   const category = params.get('category') ?? ''
   const activeCount =
      Number(Boolean(q.trim())) +
      Number(status === 'active' || status === 'inactive') +
      Number(Boolean(category))
   function push(changes: Record<string, string>) {
      const next = new URLSearchParams(params.toString())
      next.delete('page')
      for (const [key, value] of Object.entries(changes)) {
         if (value) next.set(key, value)
         else next.delete(key)
      }
      const search = next.toString()
      router.push(search ? `/admin/banners?${search}` : '/admin/banners')
   }
   return (
      <form
         onSubmit={(event) => {
            event.preventDefault()
            push({ q: query.trim() })
         }}
      >
         <FiltersCard title={t('filtersTitle')} activeCount={activeCount}>
            <div className="grid gap-3 sm:grid-cols-3">
               <label className="space-y-1 text-sm">
                  <span>{t('filterSearch')}</span>
                  <Input
                     value={query}
                     onChange={(event) => {
                        setQuery(event.target.value)
                     }}
                  />
               </label>
               <label className="space-y-1 text-sm">
                  <span>{t('filterStatus')}</span>
                  <select
                     className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                     value={status}
                     onChange={(event) => {
                        push({ status: event.target.value })
                     }}
                  >
                     <option value="">{t('filterAll')}</option>
                     <option value="active">{t('statusActive')}</option>
                     <option value="inactive">{t('statusInactive')}</option>
                  </select>
               </label>
               <label className="space-y-1 text-sm">
                  <span>{t('filterCategory')}</span>
                  <select
                     className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                     value={category}
                     onChange={(event) => {
                        push({ category: event.target.value })
                     }}
                  >
                     <option value="">{t('filterAllCategories')}</option>
                     {categories.map((item) => (
                        <option key={item.id} value={item.id}>
                           {item.title}
                        </option>
                     ))}
                  </select>
               </label>
            </div>
            <div className="mt-3 flex justify-end gap-2 border-t pt-3">
               <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                     setQuery('')
                     router.push('/admin/banners')
                  }}
               >
                  {t('filterClear')}
               </Button>
               <Button type="submit" size="sm">
                  {t('filterApply')}
               </Button>
            </div>
         </FiltersCard>
      </form>
   )
}

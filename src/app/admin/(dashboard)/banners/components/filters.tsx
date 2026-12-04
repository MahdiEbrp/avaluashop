'use client'

import { FiltersCard } from '@/components/admin/filters-card'
import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import {
   Select,
   SelectContent,
   SelectItem,
   SelectTrigger,
   SelectValue,
} from '@/components/admin/ui/select'
import { useSyncedState } from '@/hooks/use-synced-state'
import { CheckIcon, XIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useRouter, useSearchParams } from 'next/navigation'
import type { ReactNode } from 'react'

const ALL = '__all__'

function Field({
   label,
   children,
}: Readonly<{ label: string; children: ReactNode }>) {
   return (
      <label className="block">
         <span className="mb-1.5 block text-2xs leading-4 font-medium text-muted-foreground">
            {label}
         </span>
         {children}
      </label>
   )
}

export function BannerFilters({
   categories,
}: Readonly<{ categories: { id: string; title: string }[] }>) {
   const t = useTranslations('adminBanners')
   const router = useRouter()
   const params = useSearchParams()
   const q = params.get('q') ?? ''
   const [query, setQuery] = useSyncedState(q)
   const rawStatus = params.get('status')
   const status =
      rawStatus === 'active' || rawStatus === 'inactive' ? rawStatus : ALL
   const category = params.get('category')?.trim() || ALL
   const activeCount =
      Number(Boolean(q.trim())) +
      Number(status !== ALL) +
      Number(category !== ALL)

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
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
               <Field label={t('filterSearch')}>
                  <Input
                     value={query}
                     onChange={(event) => {
                        setQuery(event.target.value)
                     }}
                     aria-label={t('filterSearch')}
                     autoComplete="off"
                     className="h-10"
                  />
               </Field>
               <Field label={t('filterStatus')}>
                  <Select
                     value={status}
                     onValueChange={(value) => {
                        push({ status: value === ALL ? '' : value })
                     }}
                  >
                     <SelectTrigger
                        className="w-full"
                        aria-label={t('filterStatus')}
                     >
                        <SelectValue placeholder={t('filterAll')} />
                     </SelectTrigger>
                     <SelectContent>
                        <SelectItem value={ALL}>{t('filterAll')}</SelectItem>
                        <SelectItem value="active">
                           {t('statusActive')}
                        </SelectItem>
                        <SelectItem value="inactive">
                           {t('statusInactive')}
                        </SelectItem>
                     </SelectContent>
                  </Select>
               </Field>
               <Field label={t('filterCategory')}>
                  <Select
                     value={category}
                     onValueChange={(value) => {
                        push({ category: value === ALL ? '' : value })
                     }}
                  >
                     <SelectTrigger
                        className="w-full"
                        aria-label={t('filterCategory')}
                     >
                        <SelectValue placeholder={t('filterAllCategories')} />
                     </SelectTrigger>
                     <SelectContent>
                        <SelectItem value={ALL}>
                           {t('filterAllCategories')}
                        </SelectItem>
                        {categories.map((item) => (
                           <SelectItem key={item.id} value={item.id}>
                              {item.title}
                           </SelectItem>
                        ))}
                     </SelectContent>
                  </Select>
               </Field>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-border/70 pt-3">
               <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                     setQuery('')
                     router.push('/admin/banners')
                  }}
               >
                  <XIcon className="me-1 h-4 w-4" aria-hidden="true" />
                  {t('filterClear')}
               </Button>
               <Button type="submit" size="sm">
                  <CheckIcon className="me-1 h-4 w-4" aria-hidden="true" />
                  {t('filterApply')}
               </Button>
            </div>
         </FiltersCard>
      </form>
   )
}

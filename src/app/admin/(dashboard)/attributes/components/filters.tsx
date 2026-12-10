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
import { ATTRIBUTE_SORTS, NO_GROUP } from '@/lib/admin/attributes'
import { ATTRIBUTE_TYPES } from '@/lib/attributes'
import messages from '@/message/fa.json'
import { CheckIcon, XIcon } from 'lucide-react'
import { createTranslator } from 'next-intl'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState, type ReactNode } from 'react'

const t = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminAttributes',
})

const ALL = '__all__'

const SORT_LABELS = {
   order: t('sortOrder'),
   name: t('sortName'),
   usage: t('sortUsage'),
} as const

/** Label-over-control field — the label is part of the hit target. */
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

interface AttributeFiltersProps {
   groups: { id: string; name: string }[]
}

/**
 * URL-driven filter bar for the attributes list. Every choice lives in the
 * query string so the server component filters and paginates directly; the
 * text applies on submit, the selects push immediately.
 */
export function AttributeFilters({ groups }: Readonly<AttributeFiltersProps>) {
   const router = useRouter()
   const searchParams = useSearchParams()
   const [query, setQuery] = useState(searchParams.get('q') ?? '')

   const status = searchParams.get('status') ?? 'all'
   const sort = searchParams.get('sort') ?? 'order'
   const type = searchParams.get('type') ?? ALL
   const group = searchParams.get('group') ?? ALL

   const activeCount = [
      searchParams.get('q'),
      searchParams.get('type'),
      searchParams.get('group'),
      status === 'all' ? null : status,
      sort === 'order' ? null : sort,
   ].filter(Boolean).length

   const replace = (key: string, value: string | null) => {
      const next = new URLSearchParams(searchParams.toString())

      if (value === null || [ALL, ''].includes(value)) {
         next.delete(key)
      } else {
         next.set(key, value)
      }
      /* Any filter change starts a new result set; keeping the old page
         number would land on an empty page. */
      next.delete('page')
      router.push(`/admin/attributes?${next.toString()}`)
   }

   const onSubmit = (event: React.SyntheticEvent<HTMLFormElement>) => {
      event.preventDefault()
      replace('q', query)
   }

   const clearAll = () => {
      setQuery('')
      router.push('/admin/attributes')
   }

   return (
      <FiltersCard title={t('filtersTitle')} activeCount={activeCount}>
         <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Field label={t('filterSearchLabel')}>
               <Input
                  value={query}
                  onChange={(event) => { setQuery(event.target.value); }}
                  placeholder={t('filterSearchPlaceholder')}
                  maxLength={100}
               />
            </Field>

            <Field label={t('filterType')}>
               <Select
                  value={type}
                  onValueChange={(value) => { replace('type', value); }}
               >
                  <SelectTrigger>
                     <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                     <SelectItem value={ALL}>{t('filterTypeAll')}</SelectItem>
                     {ATTRIBUTE_TYPES.map((attributeType) => (
                        <SelectItem key={attributeType} value={attributeType}>
                           {t(`type${attributeType}` as const)}
                        </SelectItem>
                     ))}
                  </SelectContent>
               </Select>
            </Field>

            <Field label={t('filterGroup')}>
               <Select
                  value={group}
                  onValueChange={(value) => { replace('group', value); }}
               >
                  <SelectTrigger>
                     <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                     <SelectItem value={ALL}>{t('filterGroupAll')}</SelectItem>
                     <SelectItem value={NO_GROUP}>{t('filterGroupNone')}</SelectItem>
                     {groups.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                           {item.name}
                        </SelectItem>
                     ))}
                  </SelectContent>
               </Select>
            </Field>

            <Field label={t('filterStatus')}>
               <Select
                  value={status}
                  onValueChange={(value) => { replace('status', value); }}
               >
                  <SelectTrigger>
                     <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                     <SelectItem value="all">{t('statusAll')}</SelectItem>
                     <SelectItem value="active">{t('statusActive')}</SelectItem>
                     <SelectItem value="archived">
                        {t('statusArchived')}
                     </SelectItem>
                     <SelectItem value="required">
                        {t('statusRequired')}
                     </SelectItem>
                  </SelectContent>
               </Select>
            </Field>

            <Field label={t('filterSort')}>
               <Select
                  value={sort}
                  onValueChange={(value) => { replace('sort', value); }}
               >
                  <SelectTrigger>
                     <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                     {ATTRIBUTE_SORTS.map((option) => (
                        <SelectItem key={option} value={option}>
                           {SORT_LABELS[option]}
                        </SelectItem>
                     ))}
                  </SelectContent>
               </Select>
            </Field>

            <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-5">
               <Button type="submit" size="sm">
                  <CheckIcon className="me-1.5 h-4 w-4" aria-hidden="true" />
                  {t('filterApply')}
               </Button>
               {activeCount > 0 ? (
                  <Button
                     type="button"
                     size="sm"
                     variant="ghost"
                     onClick={clearAll}
                  >
                     <XIcon className="me-1.5 h-4 w-4" aria-hidden="true" />
                     {t('filterClear')}
                  </Button>
               ) : null}
            </div>
         </form>
      </FiltersCard>
   )
}

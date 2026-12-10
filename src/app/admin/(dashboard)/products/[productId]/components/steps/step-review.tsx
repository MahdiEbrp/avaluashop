'use client'

import { Button } from '@/components/admin/ui/button'
import type { Brand, Category } from '@/generated/prisma/client'
import { getPriceBreakdown } from '@/lib/price'
import { formatter } from '@/lib/utils'
import { useTranslations } from 'next-intl'
import Image from 'next/image'
import type { UseFormReturn } from 'react-hook-form'

import type { ProductFormValues, WizardStep } from '../wizard-schema'

interface StepReviewProps {
   form: UseFormReturn<ProductFormValues>
   categories: Category[]
   brands: Brand[]
   onEditStep: (step: WizardStep) => void
}

function Section({
   title,
   onEdit,
   editLabel,
   children,
}: Readonly<{
   title: string
   onEdit: () => void
   editLabel: string
   children: React.ReactNode
}>) {
   return (
      <section className="rounded-xl border border-border p-4">
         <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold">{title}</h3>
            <Button type="button" variant="ghost" size="sm" onClick={onEdit}>
               {editLabel}
            </Button>
         </div>
         <div className="text-sm">{children}</div>
      </section>
   )
}

const nf = new Intl.NumberFormat('fa-IR')

export function StepReview({
   form,
   categories,
   brands,
   onEditStep,
}: Readonly<StepReviewProps>) {
   const t = useTranslations('adminProducts')
   const values = form.getValues()
   const breakdown = getPriceBreakdown(
      values.price || 0,
      Math.min(values.discount || 0, values.price || 0)
   )
   const brand = brands.find((item) => item.id === values.brandId)
   const selectedCategories = categories.filter((category) =>
      values.categoryIds.includes(category.id)
   )
   const attributeCount = (values.attributes ?? []).length
   const variantCount = (values.variants ?? []).length

   return (
      <div className="space-y-4">
         <h2 className="text-lg font-bold">{t('reviewsTitle')}</h2>

         <Section
            title={t('reviewSectionBasic')}
            onEdit={() => {
               onEditStep('basic')
            }}
            editLabel={t('reviewEdit')}
         >
            <p className="font-medium">{values.title || t('reviewNotSet')}</p>
            {values.description ? (
               <p className="mt-1 text-muted-foreground">{values.description}</p>
            ) : null}
            <p className="mt-1 text-muted-foreground">
               {brand?.title ?? t('reviewNotSet')}
            </p>
            {values.keywords ? (
               <p className="mt-1 text-xs text-muted-foreground">{values.keywords}</p>
            ) : null}
         </Section>

         <Section
            title={t('reviewSectionMedia')}
            onEdit={() => {
               onEditStep('media')
            }}
            editLabel={t('reviewEdit')}
         >
            {values.images.length > 0 ? (
               <div className="flex flex-wrap items-center gap-2">
                  {values.images.slice(0, 6).map((src) => (
                     <div
                        key={src}
                        className="relative h-14 w-14 overflow-hidden rounded-md border border-border"
                     >
                        <Image
                           src={src}
                           alt=""
                           fill
                           sizes="56px"
                           className="object-contain"
                        />
                     </div>
                  ))}
                  <span className="text-xs text-muted-foreground">
                     {t('reviewImagesCount', { count: values.images.length })}
                  </span>
               </div>
            ) : (
               <p className="text-muted-foreground">{t('reviewNotSet')}</p>
            )}
         </Section>

         <Section
            title={t('reviewSectionPricing')}
            onEdit={() => {
               onEditStep('pricing')
            }}
            editLabel={t('reviewEdit')}
         >
            <div className="flex flex-wrap items-baseline gap-3">
               <span className="text-lg font-bold tabular-nums">
                  {t('finalPriceToman', { amount: formatter.number(breakdown.finalPrice) })}
               </span>
               {breakdown.discount > 0 ? (
                  <span className="tabular-nums text-muted-foreground line-through">
                     {t('finalPriceToman', { amount: formatter.number(breakdown.price) })}
                  </span>
               ) : null}
               <span className="text-xs text-muted-foreground">
                  {t('stockLabel')}: {formatter.number(values.stock || 0)}
               </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
               {values.isFeatured ? `${t('featuredLabel')} · ` : ''}
               {values.isFastDelivery ? `${t('fastDeliveryLabel')} · ` : ''}
               {values.isPhysical ? t('physicalLabel') : ''}
            </p>
         </Section>

         <Section
            title={t('reviewSectionOrg')}
            onEdit={() => {
               onEditStep('organization')
            }}
            editLabel={t('reviewEdit')}
         >
            <p>
               {selectedCategories.length > 0
                  ? selectedCategories.map((category) => category.title).join('، ')
                  : t('reviewNotSet')}
            </p>
         </Section>

         {/* Two cards, because they edit two steps now. One combined card
            with a single «ویرایش» would send the admin to the specs step when
            the thing they wanted to change was a SKU price. */}
         <Section
            title={t('reviewSectionSpecs')}
            onEdit={() => {
               onEditStep('specs')
            }}
            editLabel={t('reviewEdit')}
         >
            <p>
               {attributeCount > 0
                  ? t('reviewAttributesSummary', {
                       /* Persian digits, like every other count in the panel;
                          `Intl` also renders «۱۲٬۰۰۰» with the right
                          separator if these ever get large. */
                       attributes: nf.format(attributeCount),
                    })
                  : t('reviewNotSet')}
            </p>
         </Section>

         <Section
            title={t('wizardStepVariants')}
            onEdit={() => {
               onEditStep('variants')
            }}
            editLabel={t('reviewEdit')}
         >
            <p>
               {variantCount > 0
                  ? t('reviewVariantsSummary', {
                       variants: nf.format(variantCount),
                    })
                  : t('reviewNotSet')}
            </p>
         </Section>
      </div>
   )
}

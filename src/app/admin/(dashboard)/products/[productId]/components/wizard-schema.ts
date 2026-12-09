import { MAX_TOMAN } from '@/lib/money'
import * as z from 'zod'

/* Draft shapes for the specs & variants step. They mirror the types in
   `@/lib/product-wizard` / `@/lib/variants`; the zod schemas below are the
   react-hook-form source of truth, so `z.infer` must stay assignable to
   those draft types. */

export const wizardSteps = [
   'basic',
   'media',
   'pricing',
   'organization',
   'specs',
   /* «تنوع‌ها» is its own step: the spec fields describe the product, the
      variant axes decide how many SKUs exist and what each one costs. Mixing
      them in one scroll made it easy to add an axis after filling prices and
      silently regenerate the matrix. */
   'variants',
   'review',
] as const
export type WizardStep = (typeof wizardSteps)[number]

export const formSchema = z
   .object({
      title: z.string().trim().min(1).max(200),
      description: z.string().max(10_000).nullable().optional(),
      /* Comma separated in the UI, split before submission. */
      keywords: z.string().max(400).optional(),
      images: z.string().array().max(20),
      price: z.coerce.number().int().min(1).max(MAX_TOMAN),
      discount: z.coerce.number().int().min(0).max(MAX_TOMAN),
      stock: z.coerce.number().int().min(0).max(1_000_000),
      categoryIds: z.array(z.string().min(1)).min(1).max(20),
      brandId: z.string().min(1),
      isFeatured: z.boolean().default(false).optional(),
      isFastDelivery: z.boolean().default(false).optional(),
      isPhysical: z.boolean().default(true).optional(),
      /* Specs & variants — all optional: a product without attributes or
         variants is perfectly valid, the step just has nothing to show. */
      attributes: z
         .array(
            z.object({
               definitionId: z.string().min(1),
               text: z.string().max(2000).optional(),
               number: z.number().optional(),
               boolean: z.boolean().optional(),
               date: z.string().max(40).optional(),
               optionIds: z.array(z.string().min(1)).optional(),
            })
         )
         .optional(),
      options: z
         .array(
            z.object({
               id: z.string().optional(),
               title: z.string(),
               values: z.array(
                  z.object({
                     id: z.string().optional(),
                     value: z.string(),
                     colorCode: z.string().optional(),
                  })
               ),
            })
         )
         .optional(),
      variants: z
         .array(
            z.object({
               id: z.string().nullish(),
               values: z.array(z.string()),
               sku: z.string().nullish(),
               price: z.number().nullish(),
               discount: z.number().nullish(),
               stock: z.number().optional(),
               isAvailable: z.boolean().optional(),
               /* Optional gallery image for this combination. */
               image: z.string().nullish(),
            })
         )
         .optional(),
   })
   .refine((value) => value.discount <= value.price, {
      message: 'discountExceedsPrice',
      path: ['discount'],
   })

export type ProductFormValues = z.infer<typeof formSchema>

/** Fields validated before entering the next step. */
export const stepFields: Record<
   Exclude<WizardStep, 'review'>,
   (keyof ProductFormValues)[]
> = {
   basic: ['title', 'description', 'keywords', 'brandId'],
   media: ['images'],
   pricing: ['price', 'discount', 'stock'],
   organization: ['categoryIds'],
   /* Every specs field is optional, so this never blocks navigation — it
      exists so a malformed draft (never produced by the UI) would jump here. */
   specs: ['attributes'],
   /* An axis without values would produce no rows; the step shows the
      combination cap and the generated matrix. */
   variants: ['options', 'variants'],
}

export function splitKeywords(raw?: string): string[] {
   if (!raw) return []
   return [
      ...new Set(
         raw
            .split(',')
            .map((part) => part.trim())
            .filter(Boolean)
      ),
   ]
}

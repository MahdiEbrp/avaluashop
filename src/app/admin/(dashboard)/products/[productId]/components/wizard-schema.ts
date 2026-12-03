import { MAX_TOMAN } from '@/lib/money'
import * as z from 'zod'

export const wizardSteps = [
   'basic',
   'media',
   'pricing',
   'organization',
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
   })
   .refine((value) => value.discount <= value.price, {
      message: 'discountExceedsPrice',
      path: ['discount'],
   })

export type ProductFormValues = z.infer<typeof formSchema>

/** Fields validated before entering the next step. */
export const stepFields: Record<Exclude<WizardStep, 'review'>, (keyof ProductFormValues)[]> = {
   basic: ['title', 'description', 'keywords', 'brandId'],
   media: ['images'],
   pricing: ['price', 'discount', 'stock'],
   organization: ['categoryIds'],
}

export function splitKeywords(raw: string | undefined): string[] {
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

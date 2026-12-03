import * as z from 'zod'

export const bannerFormSchema = z.object({
   label: z.string().trim().min(1).max(120),
   image: z.string().min(1),
   mobileImage: z.string().optional().nullable(),
   linkUrl: z.string().trim().max(300).optional().nullable(),
   isActive: z.boolean().default(true),
   sortOrder: z.coerce.number().int().min(0).max(100_000).default(0),
   categoryIds: z.array(z.string().min(1)).max(50).default([]),
})

export type BannerFormValues = z.infer<typeof bannerFormSchema>

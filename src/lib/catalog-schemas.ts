import { mediaUrlSchema } from '@/lib/cloudinary'
import { ATTRIBUTE_TYPES } from '@/lib/attributes'
import {
   MAX_OPTION_VALUES,
   MAX_VARIANT_OPTIONS,
   MAX_VARIANTS_PER_PRODUCT,
} from '@/lib/variants'
import { MAX_TOMAN } from '@/lib/money'
import * as z from 'zod'

/**
 * Zod schemas shared by the admin catalog APIs and (client-side) the product
 * wizard, so the browser preview and the server validation can never drift
 * apart. Pure validation only — no database access here.
 */

/* ------------------------------------------------------------------ *
 * Attribute definitions & options
 * ------------------------------------------------------------------ */

export const attributeOptionInputSchema = z.object({
   id: z.string().min(1).nullish(),
   label: z.string().trim().min(1).max(100),
   value: z.string().trim().min(1).max(100),
   colorCode: z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .nullish(),
})

export const attributeDefinitionCreateSchema = z.object({
   name: z.string().trim().min(2).max(100),
   /** Optional: derived from the name when missing. */
   key: z
      .string()
      .trim()
      .regex(/^[a-z0-9_]{2,60}$/)
      .nullish(),
   type: z.enum(ATTRIBUTE_TYPES),
   /** Display unit for NUMBER attributes (گیگابایت, کیلوگرم, …). */
   unit: z.string().trim().min(1).max(30).nullish(),
   isFilterable: z.boolean().optional(),
   isRequired: z.boolean().optional(),
   showOnProductPage: z.boolean().optional(),
   /** The «مشخصات فنی» section; `null` leaves the attribute ungrouped. */
   groupId: z.string().min(1).nullish(),
   /** Applies to every category — set in T4, stored from the start. */
   isGlobal: z.boolean().optional(),
   /** Categories this attribute applies to; links are created with it. */
   categoryIds: z.array(z.string().min(1)).max(20).optional(),
   /** Initial permitted values for SELECT/COLOR types. */
   options: z
      .array(attributeOptionInputSchema)
      .max(MAX_OPTION_VALUES)
      .optional(),
})

export const attributeDefinitionPatchSchema = attributeDefinitionCreateSchema
   .partial()
   .omit({ key: true })
   .extend({
      name: z.string().trim().min(2).max(100).optional(),
   })
   .refine((value) => Object.keys(value).length > 0, {
      message: 'At least one field is required',
   })

export const categoryAttributeLinkSchema = z.object({
   attributeId: z.string().min(1),
   isRequired: z.boolean().optional(),
   sortOrder: z.number().int().min(0).max(1000).optional(),
})

/* ------------------------------------------------------------------ *
 * Product attribute values
 * ------------------------------------------------------------------ */

export const attributeValueDraftSchema = z.object({
   definitionId: z.string().min(1),
   text: z.string().max(2000).nullish(),
   number: z.number().nullish(),
   boolean: z.boolean().nullish(),
   /** ISO date string. */
   date: z.string().max(40).nullish(),
   optionIds: z.array(z.string().min(1)).max(MAX_OPTION_VALUES).nullish(),
})

export const attributeValuesSchema = z
   .array(attributeValueDraftSchema)
   .max(100)

/* ------------------------------------------------------------------ *
 * Product options & variants
 * ------------------------------------------------------------------ */

export const productOptionInputSchema = z.object({
   id: z.string().min(1).nullish(),
   title: z.string().trim().min(1).max(60),
   values: z
      .array(
         z.object({
            id: z.string().min(1).nullish(),
            value: z.string().trim().min(1).max(60),
            colorCode: z
               .string()
               .trim()
               .regex(/^#[0-9a-fA-F]{6}$/)
               .nullish(),
         })
      )
      .min(1)
      .max(MAX_OPTION_VALUES),
})

export const productOptionsSchema = z
   .array(productOptionInputSchema)
   .max(MAX_VARIANT_OPTIONS)

export const productVariantInputSchema = z.object({
   id: z.string().min(1).nullish(),
   /**
    * One value string per option, aligned with the `options` array order.
    * The server resolves them to `ProductOptionValue` rows; an unknown value
    * is a 400, never a silent skip.
    */
   values: z.array(z.string().trim().min(1).max(60)).min(1),
   sku: z.string().trim().min(1).max(60).nullish(),
   price: z.number().int().positive().max(MAX_TOMAN).nullish(),
   discount: z.number().int().min(0).max(MAX_TOMAN).nullish(),
   stock: z.number().int().min(0).max(1_000_000).optional(),
   image: mediaUrlSchema.nullish(),
   isAvailable: z.boolean().optional(),
})

export const productVariantsSchema = z
   .array(productVariantInputSchema)
   .max(MAX_VARIANTS_PER_PRODUCT)

export const productStatusSchema = z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED'])
/**
 * Digikala-style storefront domain types.
 *
 * Money is always an exact integer number of Toman (see `@/lib/money`);
 * percentages are plain numbers (0–100); dates in presentation code are
 * ISO-8601 strings or `Date` objects, never locale-formatted text.
 */

/** A brand shown on product cards, the brand strip and the PDP. */
export interface ProductBrand {
   id: string
   title: string
   /** Remote URL when the admin uploaded one; `null` falls back to a monogram. */
   logo: string | null
}

/** A category at any level of the catalog (the schema is flat today). */
export interface ProductCategory {
   id: string
   title: string
   description?: string | null
}

/** One image of a product gallery. */
export interface ProductImage {
   url: string
   alt?: string
}

/** `price`/`discount` as stored (integer Toman), plus the derived values the UI needs. */
export interface PriceBreakdown {
   /** Shelf price before any discount, integer Toman. */
   price: number
   /** Absolute discount in integer Toman (never a percentage). */
   discount: number
   /** `price - discount`, floored at zero. */
   finalPrice: number
   /** Rounded 0–100 percentage — what badges display. */
   discountPercent: number
}

/** Aggregated rating shown as stars (computed from `ProductReview`). */
export interface RatingSummary {
   /** Weighted average, 0–5, already rounded to one decimal for display. */
   average: number
   /** Number of published reviews. */
   count: number
   /** Distribution per star, index 0 = one star … index 4 = five stars. */
   distribution: [number, number, number, number, number]
}

/** Everything a product card renders. Structurally compatible with `ProductWithIncludes`. */
export interface ProductSummary {
   id: string
   title: string
   description?: string | null
   brand: ProductBrand | null
   categories: ProductCategory[]
   /** Integer Toman before discount. */
   price: number
   /** Integer Toman absolute discount. */
   discount: number
   isAvailable: boolean
   /** Express fulfilment tag; omitted products are treated as standard delivery. */
   isFastDelivery?: boolean
   /** Remaining stock; drives the low-stock and sold-out warnings. */
   stock: number
   images: string[]
   rating?: RatingSummary
   /** Units sold across settled orders — powers the "x عدد فروخته شد" bar. */
   soldCount?: number
}

/** A single value of a variant option (e.g. «مشکی» of «رنگ»). */
export interface VariantValue {
   id: string
   label: string
   /** When false the value is shown struck through and cannot be picked. */
   available: boolean
   /** Optional swatch color for color-like options. */
   hex?: string
   /** Optional explicit price override (integer Toman). */
   priceOffset?: number
}

/** A variant axis such as «رنگ» or «سایز». */
export interface VariantOption {
   id: string
   label: string
   values: VariantValue[]
}

/** Props of the generic, controlled variant selector. */
export interface VariantSelection {
   [optionId: string]: string
}

/** A key/value specification row rendered in the «مشخصات فنی» table. */
export interface TechSpecRow {
   label: string
   value: string
}

/** A titled group of specification rows. */
export interface TechSpecGroup {
   title: string
   rows: TechSpecRow[]
}

/** The shop itself (single-vendor marketplace). */
export interface StoreSeller {
   id: string
   name: string
   /** Years the store has operated, shown as "سابقه". */
   yearsActive?: number
   /** 0–5 buyer-facing seller rating. */
   rating?: number
}

/** An offer from another seller for the same product (renders only when present). */
export interface OtherSellerOffer {
   id: string
   seller: StoreSeller
   /** Integer Toman. */
   finalPrice: number
   shippingLabel: string
   deliveryDays: number
}

/** AI/editorial review attached to a product (renders only when present). */
export interface ExpertReview {
   score: number
   summary: string
   pros: string[]
   cons: string[]
   verdict: string
   author?: string | null
}

/** A buyer question & its accepted answer. */
export interface ProductQuestion {
   id: string
   question: string
   askerName: string
   createdAt: string
   answer?: string | null
   answererName?: string | null
   helpfulCount: number
}

/** One review as the user-reviews section consumes it. */
export interface ProductReviewItem {
   id: string
   rating: number
   text: string
   authorName: string
   createdAt: string
   /** Helpful votes cast from this browser (client-persisted). */
   helpfulFromMe: boolean
}

/** Filter chips above the review list. */
export type ReviewFilter = 'all' | 'five' | 'four' | 'three' | 'two' | 'one'

/** Sort order of the review list. */
export type ReviewSort = 'newest' | 'oldest'

/** Props passed to the sticky buy-box / mobile buy bar. */
export interface BuyBoxProduct {
   id: string
   title: string
   brand?: ProductBrand | null
   price: number
   discount: number
   isAvailable: boolean
   isFastDelivery?: boolean
   stock: number
   images: string[]
   rating?: RatingSummary
}

/** A tab in the PDP scroll-spy bar. */
export interface ProductTab {
   id: string
   label: string
}

/**
 * Home-page view models. Everything here is produced on the server from real
 * tables (`Banner`, `Category`, `Brand`, `Product`, `Blog`); components never
 * reach for the database themselves.
 */

/** One slide of the hero slider — built from a `Banner` row. */
export interface HeroBanner {
   id: string
   label: string
   image: string
   /** Destination when the slide is activated. */
   href: string
}

/** A round shortcut in the horizontal icon rail. */
export interface ShortcutItem {
   id: string
   label: string
   href: string
   /** Lucide icon key resolved by the component (kept data-serializable). */
   icon:
      | 'phone'
      | 'laptop'
      | 'watch'
      | 'headphones'
      | 'cable'
      | 'bag'
      | 'gift'
      | 'shirt'
      | 'sparkles'
      | 'home'
}

/** A square category tile in the category grid. */
export interface CategoryTile {
   id: string
   title: string
   href: string
   productCount: number
}

/** One product inside the Amazing Offers rail, with its sell-through bar. */
export interface AmazingOffer {
   id: string
   title: string
   image: string | null
   /** Integer Toman before discount. */
   price: number
   /** Integer Toman absolute discount. */
   discount: number
   isFastDelivery: boolean
   stock: number
   /** Units sold across settled orders. */
   soldCount: number
   /** 0–100: `soldCount / (soldCount + stock)`, rounded. */
   soldPercent: number
}

/** The Amazing Offers gradient card, countdown included. */
export interface AmazingOffersData {
   offers: AmazingOffer[]
   /** ISO-8601 instant the campaign countdown targets. */
   endsAt: string
}

/** A promotional tile in the 1/2/4-column promo grid. */
export interface PromoBanner {
   id: string
   label: string
   image: string
   href: string
}

/** A brand in the brand strip; renders a monogram when `logo` is null. */
export interface BrandItem {
   id: string
   title: string
   logo: string | null
   href: string
}

/** A storefront-magazine card in the Mag section. */
export interface MagArticle {
   slug: string
   title: string
   image: string
   description: string
   /** ISO-8601 publication date; formatted with `fa-IR` in the component. */
   publishedAt: string
   href: string
}

/** Config of the SEO text block under the fold. */
export interface SeoTextContent {
   title: string
   body: string
   /** Link shown by the "expand" toggle. */
   href: string
}

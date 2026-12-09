import { isDraftFilled } from './attribute-inputs'

/** The parts of a draft the orphan check reads. */
export interface DraftLike {
   definitionId: string
   text?: string
   number?: number
   boolean?: boolean
   date?: string
   optionIds?: string[]
}

/**
 * Drafts whose definition is no longer in the product's effective set.
 *
 * Changing a product's category is allowed to drop attributes — «حافظه» is not
 * a property of a handbag — but the *values* the admin already typed do not
 * disappear from the form: they sit in `attributes[]` keyed by a definition
 * nothing renders any more. The next save writes them anyway, and the product
 * carries a value for an attribute its own category says does not apply.
 *
 * Two honest options, and this module supports both:
 *
 *   - **keep** — the value stays because a shopper comparing the product
 *     against last week's page would otherwise see a spec vanish;
 *   - **drop** — the value goes, and the panel says so rather than deleting it
 *     behind the admin's back.
 *
 * Either way the admin is told. What is not acceptable is the current
 * behaviour: silently carry it, or silently lose it.
 */
export function orphanDrafts(
   definitions: { id: string }[],
   drafts: DraftLike[]
): DraftLike[] {
   const inScope = new Set(definitions.map((definition) => definition.id))

   return drafts.filter(
      (draft) =>
         !inScope.has(draft.definitionId) && isDraftFilled(draft)
   )
}

/**
 * The drafts to submit: everything still in scope, plus the ones the admin
 * chose to keep.
 *
 * `keepOrphans` is the switch the panel's checkbox drives. Without it, a
 * dropped category takes its values with it on save — which is the right
 * default only if the admin was told.
 */
export function draftsToSubmit<T extends DraftLike>(
   definitions: { id: string }[],
   drafts: T[],
   keepOrphans: boolean
): T[] {
   if (keepOrphans) return drafts

   const inScope = new Set(definitions.map((definition) => definition.id))

   return drafts.filter((draft) => inScope.has(draft.definitionId))
}

/** «۲ مقدار از دستهٔ قبلی» — the count for the banner. */
export function orphanCount(
   definitions: { id: string }[],
   drafts: DraftLike[]
): number {
   return orphanDrafts(definitions, drafts).length
}

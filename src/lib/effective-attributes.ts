/**
 * One source of truth for «which attributes does a product in these
 * categories have to answer».
 *
 * Before this module, four places computed that list four different ways:
 * the admin attribute GET matched direct links only, the server-side publish
 * gate matched direct links, the client-side wizard badge matched direct
 * links, and the storefront facet builder matched direct links. All four were
 * wrong in the same way — a product in «گوشی › سامسونگ» silently ignored the
 * attributes linked to «گوشی» — and each was wrong *differently* once
 * inheritance was added to one of them.
 *
 * The rule, applied identically everywhere:
 *
 *   1. Start from the categories the product is in, then walk **up** through
 *      their ancestors. A link on any ancestor applies to the leaf.
 *   2. A **global** attribute (`isGlobal`) applies regardless of category.
 *   3. When the same attribute is reachable through more than one category,
 *      the **nearest** category wins for `isRequired` and `sortOrder` — the
 *      leaf's own link overrides its parent's, which overrides the root's.
 *   4. Only active definitions are returned. A retired attribute stops being
 *      asked for, but the values already stored are untouched.
 *
 * Distance is measured in edges from the product's own category, so a direct
 * link is 0, the parent is 1, and so on. Between two categories at the same
 * distance the order is the caller's order, which keeps the result stable
 * across renders instead of depending on Map iteration luck.
 */

/** A category row, as the resolver needs it. */
export interface CategoryNode {
   id: string
   parentId: string | null
}

/** A `CategoryAttribute` row with the definition fields the resolver reads. */
export interface CategoryAttributeLink {
   categoryId: string
   attributeId: string
   isRequired: boolean
   sortOrder: number
   attribute: {
      id: string
      name: string
      key: string
      type: string
      unit: string | null
      isActive: boolean
      isGlobal: boolean
      isFilterable: boolean
      isRequired: boolean
      showOnProductPage: boolean
      groupId: string | null
   }
}

/** An `AttributeDefinition` row, for the global-attribute pass. */
export interface GlobalAttribute {
   id: string
   name: string
   key: string
   type: string
   unit: string | null
   isActive: boolean
   isGlobal: boolean
   isFilterable: boolean
   isRequired: boolean
   showOnProductPage: boolean
   groupId: string | null
}

/** One resolved attribute, with where it came from. */
export interface EffectiveAttribute {
   id: string
   name: string
   key: string
   type: string
   unit: string | null
   isFilterable: boolean
   /** Whether the *product* must fill it, after the nearest-category override. */
   isRequired: boolean
   showOnProductPage: boolean
   groupId: string | null
   /** The category whose link won, or `null` for a global attribute. */
   sourceCategoryId: string | null
   /** 0 for the product's own category, 1 for its parent, … */
   distance: number
   /** The winning link's `sortOrder`; globals sort by name instead. */
   sortOrder: number
}

/**
 * Every category the given ids reach through `parentId`, with its distance.
 *
 * A cycle — which the API refuses to create, but a direct database edit can —
 * would otherwise loop forever, so a category already seen is not walked
 * again. The first (shortest) distance wins, which is also the correct one.
 */
export function categoryDistances(
   categoryIds: readonly string[],
   nodes: readonly CategoryNode[]
): Map<string, number> {
   const parentOf = new Map(nodes.map((node) => [node.id, node.parentId]))
   const distances = new Map<string, number>()

   for (const startId of categoryIds) {
      let current: string | null = startId
      let distance = 0
      /* Walking up from one category can reach another category the caller
         listed too. Marking a row «seen» would then freeze the longer path:
         ['گلکسی','موبایل'] set «موبایل» to 2 on the first walk and the second
         walk could never correct it to 0. So the check is a *minimum*, and a
         walk continues past a known row while it can still improve it. */
      const seen = new Set<string>()

      while (current !== null && !seen.has(current)) {
         seen.add(current)
         const known = distances.get(current)

         if (known !== undefined && known <= distance) break
         distances.set(current, distance)

         current = parentOf.get(current) ?? null
         distance += 1
      }
   }

   return distances
}

/**
 * Resolve the attributes that apply to a product in `categoryIds`.
 *
 * `links` may contain links for every category in the shop; the resolver
 * filters to the ones that are reachable. Passing a narrow set is a
 * performance choice, never a correctness one.
 */
export function resolveEffectiveAttributes(
   categoryIds: readonly string[],
   nodes: readonly CategoryNode[],
   links: readonly CategoryAttributeLink[],
   globals: readonly GlobalAttribute[] = []
): EffectiveAttribute[] {
   const distances = categoryDistances(categoryIds, nodes)
   const winners = new Map<string, EffectiveAttribute>()

   const consider = (candidate: EffectiveAttribute) => {
      const existing = winners.get(candidate.id)
      if (!existing) {
         winners.set(candidate.id, candidate)

         return
      }

      /* Nearest category wins. A global attribute has no category, so any
         real link outranks it for `isRequired` — an attribute that is
         required in this category is required here even if it is only
         offered globally elsewhere. */
      /* Globals are added after `consider` has run for every link and skip
         the map entirely (`winners.has`), so both sides are always links
         here and the `null` arm cannot be taken — it stays as the written
         statement of «a global ranks last». */
      /* v8 ignore next 3 */
      const existingRank = existing.sourceCategoryId === null ? Number.MAX_SAFE_INTEGER : existing.distance
      /* v8 ignore next 2 */
      const candidateRank =
         candidate.sourceCategoryId === null ? Number.MAX_SAFE_INTEGER : candidate.distance

      if (
         candidateRank < existingRank ||
         (candidateRank === existingRank &&
            candidate.sortOrder < existing.sortOrder)
      ) {
         winners.set(candidate.id, candidate)
      }
   }

   for (const link of links) {
      if (!link.attribute.isActive) continue

      const distance = distances.get(link.categoryId)
      if (distance === undefined) continue

      consider({
         id: link.attribute.id,
         name: link.attribute.name,
         key: link.attribute.key,
         type: link.attribute.type,
         unit: link.attribute.unit,
         isFilterable: link.attribute.isFilterable,
         isRequired: link.isRequired || link.attribute.isRequired,
         showOnProductPage: link.attribute.showOnProductPage,
         groupId: link.attribute.groupId,
         sourceCategoryId: link.categoryId,
         distance,
         sortOrder: link.sortOrder,
      })
   }

   /* Globals come from their own list rather than from `links`: an attribute
      can be global while being linked to no category at all, and it still
      applies everywhere. A global that *is* linked keeps its category-derived
      entry above, which is the more specific answer. */
   for (const attribute of globals) {
      if (!attribute.isActive || !attribute.isGlobal) continue
      if (winners.has(attribute.id)) continue

      winners.set(attribute.id, {
         id: attribute.id,
         name: attribute.name,
         key: attribute.key,
         type: attribute.type,
         unit: attribute.unit,
         isFilterable: attribute.isFilterable,
         isRequired: attribute.isRequired,
         showOnProductPage: attribute.showOnProductPage,
         groupId: attribute.groupId,
         sourceCategoryId: null,
         distance: Number.MAX_SAFE_INTEGER,
         sortOrder: Number.MAX_SAFE_INTEGER,
      })
   }

   return [...winners.values()].toSorted((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder
      if (a.distance !== b.distance) return a.distance - b.distance

      return a.name.localeCompare(b.name, 'fa')
   })
}

/**
 * The same resolution for a set of definitions and their global flags, when
 * the caller has no links to pass — the storefront facet builder reads
 * definitions directly and only needs the filter.
 */
export function isEffectiveForCategory(
   attribute: { id: string; isGlobal: boolean; isActive: boolean },
   effective: readonly EffectiveAttribute[]
): boolean {
   return (
      attribute.isActive &&
      (attribute.isGlobal || effective.some((row) => row.id === attribute.id))
   )
}

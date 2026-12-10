/**
 * What the metadata migration decides, without touching a database.
 *
 * Split from the script itself so the rules — which pairs become spec lines,
 * which keys are safe, which blobs are unrepresentable — can be tested without
 * a generated Prisma client or a live connection.
 */

export interface SpecPair {
   label: string
   text?: string
   number?: number
   boolean?: boolean
}

/** The `key` for a definition created from a label. */
export function keyFromLabel(label: string): string {
   return label
      .trim()
      .toLowerCase()
      .replaceAll(/\s+/g, '_')
      .replaceAll(/[^\p{L}\p{N}_]/gu, '')
      .slice(0, 60)
}

/**
 * Scalar pairs from the JSON blob, deduplicated by label.
 *
 * Anything nested, `null`, or longer than 500 characters is skipped: the
 * attribute value column is a spec line, not a document, and a nested object
 * has no sensible one-line rendering.
 */
export function specPairs(metadata: unknown): SpecPair[] {
   if (metadata === null || typeof metadata !== 'object') return []
   if (Array.isArray(metadata)) return []

   const pairs: SpecPair[] = []
   const seen = new Set<string>()

   for (const [rawLabel, value] of Object.entries(metadata)) {
      const label = rawLabel.trim()

      if (label === '' || seen.has(label)) continue

      if (typeof value === 'string') {
         if (value.trim() === '' || value.length > 500) continue
         pairs.push({ label, text: value.trim() })
      } else if (typeof value === 'number' && Number.isFinite(value)) {
         pairs.push({ label, number: value })
      } else if (typeof value === 'boolean') {
         pairs.push({ label, boolean: value })
      } else {
         /* Nested object or array — the caller reports these separately. */
         continue
      }

      seen.add(label)
   }

   return pairs
}

/** Labels the script cannot migrate, so the report can name them. */
export function skippedLabels(metadata: unknown): string[] {
   if (metadata === null || typeof metadata !== 'object') return []
   if (Array.isArray(metadata)) return []

   return Object.entries(metadata)
      .filter(([label, value]) => {
         if (label.trim() === '') return true
         if (typeof value === 'string') return value.trim() === '' || value.length > 500

         return (
            typeof value !== 'number' &&
            typeof value !== 'boolean' &&
            !(typeof value === 'number' && Number.isFinite(value))
         )
      })
      .map(([label]) => label)
}


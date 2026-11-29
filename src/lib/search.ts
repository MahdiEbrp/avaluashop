import { toLatinDigits } from '@/lib/digits'

/**
 * Persian-aware catalogue search.
 *
 * PostgreSQL's `ILIKE` (what Prisma's `mode: 'insensitive'` compiles to) only
 * folds ASCII case. It cannot know that `كيف` and `کیف` are the same word, that
 * `ی` and `ي` are the same letter, or that `می‌رود` and `میرود` are the same
 * lookup — so a shopper typing on an Arabic keyboard found nothing.
 *
 * The stored text is left exactly as the admin wrote it; instead the *query* is
 * expanded into the handful of spellings it can have. Two letters and one ZWNJ
 * position give at most a few variants, which is both cheap and predictable.
 */

/** Arabic letter → every way Iranians spell the same letter. */
const LETTER_GROUPS: readonly (readonly string[])[] = [
   ['ی', 'ي', 'ى'],
   ['ک', 'ك'],
   ['ه', 'ة', 'ۀ'],
   ['ا', 'أ', 'إ', 'آ', 'ٱ'],
   ['و', 'ؤ'],
]

/** ZWNJ (U+200C) is invisible and typed by half of all Persian keyboards. */
const ZWNJ = '\u200C'

/** Keep a pathological query from turning into a Cartesian explosion. */
export const MAX_SEARCH_VARIANTS = 8

/** Normalize digits, tatweel, whitespace and diacritics without dropping words. */
export function normalizeSearchInput(raw: string): string {
   return toLatinDigits(raw)
      .replaceAll('\u0640', '')
      .replaceAll(/[\u064B-\u0652]/g, '')
      .replaceAll(/\s+/g, ' ')
      .trim()
      .toLocaleLowerCase('fa-IR')
}

/**
 * Every spelling of `query` worth asking the database about, normalized and
 * de-duplicated. The plain query is always first, so the common case stays one
 * clause on the index.
 */
export function searchVariants(raw: string): string[] {
   const base = normalizeSearchInput(raw)
   /* Callers only build variants for a non-empty query; the guard keeps the
      function safe on its own. */
   /* v8 ignore next */
   if (base === '') return []

   /* ZWNJ first: `می‌رود` → `میرود`, and both are searched. */
   const spellings = new Set<string>([base, base.replaceAll(ZWNJ, '')])
   let variants = [...spellings]

   for (const group of LETTER_GROUPS) {
      variants = variants.flatMap((variant) => {
         const present = group.filter((letter) => variant.includes(letter))
         if (present.length === 0) return [variant]

         return present.flatMap((letter) =>
            group.map((replacement) =>
               replacement === letter
                  ? variant
                  : variant.replaceAll(letter, replacement)
            )
         )
      })

      if (variants.length >= MAX_SEARCH_VARIANTS) break
   }

   return [...new Set(variants)].slice(0, MAX_SEARCH_VARIANTS)
}

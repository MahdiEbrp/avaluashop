/**
 * Unicode-aware URL slugifier without dynamic RegExp construction.
 */
export function slugify(input: string): string {
   return input
      .normalize('NFKD')
      .replaceAll(/[\u0300-\u036F\u064B-\u0652\u200C]/g, '')
      .toLowerCase()
      .replaceAll(/[^\p{L}\p{N}\s-]/gu, ' ')
      .trim()
      .replaceAll(/\s+/g, '-')
      .replaceAll(/-+/g, '-')
}

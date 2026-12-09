/**
 * The colours offered in the attribute-option picker, plus the helpers that
 * turn a hex string into something a swatch can render.
 *
 * The hex values are the ones shoppers recognise for these names — «قرمز»
 * rendering as a dusty pink would be worse than showing no colour at all, so
 * the palette is opinionated rather than a generic 16-colour set.
 */

export interface PaletteColor {
   /** Persian name, shown as the tooltip and used as the default option label. */
   name: string
   hex: string
}

export const COLOR_PALETTE: readonly PaletteColor[] = [
   { name: 'مشکی', hex: '#000000' },
   { name: 'سفید', hex: '#FFFFFF' },
   { name: 'خاکستری', hex: '#6B7280' },
   { name: 'نقره‌ای', hex: '#C0C0C0' },
   { name: 'قرمز', hex: '#DC2626' },
   { name: 'نارنجی', hex: '#F97316' },
   { name: 'زرد', hex: '#FACC15' },
   { name: 'سبز', hex: '#16A34A' },
   { name: 'فیروزه‌ای', hex: '#14B8A6' },
   { name: 'آبی', hex: '#2563EB' },
   { name: 'سرمه‌ای', hex: '#1E3A8A' },
   { name: 'بنفش', hex: '#7C3AED' },
   { name: 'صورتی', hex: '#DB2777' },
   { name: 'قهوه‌ای', hex: '#78350F' },
   { name: 'بژ', hex: '#D6C7A1' },
   { name: 'طلایی', hex: '#D4AF37' },
] as const

/** `#rrggbb`, upper-cased, or `null` when the input is not a full hex colour. */
export function normalizeHex(value: string | null | undefined): string | null {
   if (!value) return null
   const trimmed = value.trim()
   if (!/^#?[0-9a-fA-F]{6}$/.test(trimmed)) return null
   return `#${trimmed.replace('#', '').toUpperCase()}`
}

/**
 * Whether a `#rrggbb` value is dark enough that a check mark drawn on top of
 * it must be white. Uses the ITU-R BT.601 luma weights, which track perceived
 * brightness closely enough for a 16px swatch.
 */
export function isDarkColor(hex: string): boolean {
   const normalized = normalizeHex(hex)
   if (!normalized) return false
   const r = Number.parseInt(normalized.slice(1, 3), 16)
   const g = Number.parseInt(normalized.slice(3, 5), 16)
   const b = Number.parseInt(normalized.slice(5, 7), 16)
   return (r * 299 + g * 587 + b * 114) / 1000 < 140
}

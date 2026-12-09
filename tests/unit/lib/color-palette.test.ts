import { COLOR_PALETTE, isDarkColor, normalizeHex } from '@/lib/color-palette'

describe('COLOR_PALETTE', () => {
   it('offers every colour as a distinct, fully-qualified hex', () => {
      const hexes = COLOR_PALETTE.map((color) => color.hex)
      const names = COLOR_PALETTE.map((color) => color.name)

      expect(new Set(hexes).size).toBe(hexes.length)
      expect(new Set(names).size).toBe(names.length)
      for (const hex of hexes) {
         /* The API's schema only accepts `#rrggbb`; a shorthand like `#fff`
            would be rejected after the user had already picked it. */
         expect(hex).toMatch(/^#[0-9A-F]{6}$/)
         expect(normalizeHex(hex)).toBe(hex)
      }
   })
})

describe('normalizeHex', () => {
   it('adds the hash and upper-cases', () => {
      expect(normalizeHex('dc2626')).toBe('#DC2626')
      expect(normalizeHex('#dc2626')).toBe('#DC2626')
      expect(normalizeHex('  #DC2626  ')).toBe('#DC2626')
   })

   it('rejects anything that is not a six-digit hex', () => {
      expect(normalizeHex('')).toBeNull()
      expect(normalizeHex(null)).toBeNull()
      /* The signature takes `string | null | undefined`; a missing value has
         to read as "no colour" rather than throw. */
      expect(normalizeHex()).toBeNull()
      expect(normalizeHex('#fff')).toBeNull()
      expect(normalizeHex('#GGGGGG')).toBeNull()
      expect(normalizeHex('red')).toBeNull()
      expect(normalizeHex('#dc26267')).toBeNull()
   })
})

describe('isDarkColor', () => {
   it('treats black as dark and white as light', () => {
      expect(isDarkColor('#000000')).toBe(true)
      expect(isDarkColor('#FFFFFF')).toBe(false)
   })

   it('weighs green much more heavily than blue', () => {
      /* Pure green is perceived far brighter than pure blue at the same
         channel value, which is the whole reason for luma weighting. A plain
         average would put both at 85 and call them equal. */
      expect(isDarkColor('#00FF00')).toBe(false)
      expect(isDarkColor('#0000FF')).toBe(true)
   })

   it('falls back to light for an unparseable value', () => {
      expect(isDarkColor('nope')).toBe(false)
   })
})

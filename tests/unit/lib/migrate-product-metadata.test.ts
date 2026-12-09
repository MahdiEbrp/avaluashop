/**
 * The pure half of the metadata migration.
 *
 * The database half has no unit tests — it is one `create` call per row and
 * the script is idempotent, so a dry run against the dev database is the real
 * check. What *is* worth testing is the decision of what to migrate: which
 * pairs are spec lines and which have no one-line rendering.
 */

import {
   keyFromLabel,
   skippedLabels,
   specPairs,
} from '../../../scripts/product-metadata-rules'

describe('keyFromLabel', () => {
   it('keeps Persian letters', () => {
      expect(keyFromLabel('جنس محصول')).toBe('جنس_محصول')
   })

   it('lowercases and joins Latin words', () => {
      expect(keyFromLabel('Battery Life')).toBe('battery_life')
   })

   it('drops punctuation the schema would not take', () => {
      expect(keyFromLabel('وزن (گرم)')).toBe('وزن_گرم')
   })

   it('collapses runs of whitespace', () => {
      expect(keyFromLabel('  a   b  ')).toBe('a_b')
   })

   it('returns an empty string when nothing survives', () => {
      /* The caller falls back to `attribute` rather than creating a blank key. */
      expect(keyFromLabel('!!!')).toBe('')
   })

   it('caps the length so an absurd label does not become an absurd key', () => {
      expect(keyFromLabel('a'.repeat(200))).toHaveLength(60)
   })
})

describe('specPairs', () => {
   it('reads a string as text', () => {
      expect(specPairs({ جنس: 'چرم' })).toEqual([
         { label: 'جنس', text: 'چرم' },
      ])
   })

   it('reads a number as a number', () => {
      expect(specPairs({ وزن: 250 })).toEqual([
         { label: 'وزن', number: 250 },
      ])
   })

   it('reads a boolean as a boolean', () => {
      expect(specPairs({ ضدآب: true })).toEqual([
         { label: 'ضدآب', boolean: true },
      ])
   })

   it('keeps all three kinds from one blob', () => {
      expect(specPairs({ a: 'x', b: 1, c: false })).toHaveLength(3)
   })

   it('trims the label and the value', () => {
      expect(specPairs({ '  جنس  ': '  چرم  ' })).toEqual([
         { label: 'جنس', text: 'چرم' },
      ])
   })

   it('drops an empty label', () => {
      expect(specPairs({ '   ': 'x' })).toEqual([])
   })

   it('drops an empty string', () => {
      /* An empty spec line renders as a label with nothing next to it. */
      expect(specPairs({ جنس: ' '.repeat(3) })).toEqual([])
   })

   it('drops a string too long to be a spec line', () => {
      expect(specPairs({ description: 'x'.repeat(501) })).toEqual([])
   })

   it('reads metadata that is not an object as nothing', () => {
      expect(specPairs(null)).toEqual([])
      expect(specPairs('text')).toEqual([])
      expect(specPairs([])).toEqual([])
   })

   it('keeps the first of two labels that differ only in spacing', () => {
      /* `\u200c` and a trailing space both trim away, so the second would be a
         duplicate row on the same definition. */
      expect(specPairs({ 'جنس ': 'چرم', 'جنس': 'کتان' })).toEqual([
         { label: 'جنس', text: 'چرم' },
      ])
   })
})

describe('skippedLabels', () => {
   it('names a nested object', () => {
      expect(skippedLabels({ رنگ: { a: 1 } })).toEqual(['رنگ'])
   })

   it('names an array', () => {
      expect(skippedLabels({ tags: ['a', 'b'] })).toEqual(['tags'])
   })

   it('names a null', () => {
      expect(skippedLabels({ note: null })).toEqual(['note'])
   })

   it('does not name what specPairs keeps', () => {
      expect(skippedLabels({ a: 'x', b: 1, c: true })).toEqual([])
   })

   it('reads metadata that is not an object as nothing', () => {
      expect(skippedLabels(null)).toEqual([])
      expect(skippedLabels([1, 2])).toEqual([])
   })
})

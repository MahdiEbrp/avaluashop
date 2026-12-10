import {
   draftsToSubmit,
   orphanCount,
   orphanDrafts,
} from '@/lib/orphan-attribute-drafts'

const definitions = [{ id: 'memory' }, { id: 'color' }]

describe('orphanDrafts', () => {
   it('finds a value whose definition left the category', () => {
      /* «حافظه» is not a property of a handbag. */
      const drafts = [{ definitionId: 'ram', text: '8GB' }]

      expect(orphanDrafts(definitions, drafts)).toEqual(drafts)
   })

   it('leaves in-scope drafts alone', () => {
      expect(
         orphanDrafts(definitions, [{ definitionId: 'memory', text: '128GB' }])
      ).toEqual([])
   })

   it('ignores an orphan that is only whitespace', () => {
      /* Nothing was typed, so there is nothing to warn about — and nothing to
         lose. */
      expect(
         orphanDrafts(definitions, [{ definitionId: 'ram', text: ' '.repeat(3) }])
      ).toEqual([])
   })

   it('ignores an orphan with an empty selection', () => {
      expect(
         orphanDrafts(definitions, [{ definitionId: 'ram', optionIds: [] }])
      ).toEqual([])
   })

   it('counts a zero as a real value', () => {
      /* 0 discount is a decision, not an absence. */
      expect(
         orphanDrafts(definitions, [{ definitionId: 'ram', number: 0 }])
      ).toHaveLength(1)
   })

   it('counts «no» as a real answer', () => {
      expect(
         orphanDrafts(definitions, [{ definitionId: 'ram', boolean: false }])
      ).toHaveLength(1)
   })

   it('finds several at once', () => {
      expect(
         orphanDrafts(definitions, [
            { definitionId: 'ram', text: '8GB' },
            { definitionId: 'memory', text: '128GB' },
            { definitionId: 'cpu', text: 'M3' },
         ])
      ).toHaveLength(2)
   })

   it('returns nothing when every definition went away but no value was set', () => {
      expect(orphanDrafts([], [{ definitionId: 'ram' }])).toEqual([])
   })
})

describe('draftsToSubmit', () => {
   const drafts = [
      { definitionId: 'memory', text: '128GB' },
      { definitionId: 'ram', text: '8GB' },
   ]

   it('drops orphans when the admin opts out', () => {
      expect(draftsToSubmit(definitions, drafts, false)).toEqual([
         { definitionId: 'memory', text: '128GB' },
      ])
   })

   it('submits everything when the admin opts in', () => {
      expect(draftsToSubmit(definitions, drafts, true)).toEqual(drafts)
   })

   it('keeps in-scope drafts either way', () => {
      /* The switch must never take away a value that still applies. */
      for (const keep of [true, false]) {
         expect(
            draftsToSubmit(definitions, drafts, keep).map(
               (draft) => draft.definitionId
            )
         ).toContain('memory')
      }
   })

   it('preserves the original value objects', () => {
      /* Deep-equal, not a rebuild: `shouldDirty` compares these. */
      expect(draftsToSubmit(definitions, drafts, true)[0]).toBe(drafts[0])
   })
})

describe('orphanCount', () => {
   it('counts what the banner says', () => {
      expect(
         orphanCount(definitions, [
            { definitionId: 'ram', text: '8GB' },
            { definitionId: 'cpu', text: 'M3' },
         ])
      ).toBe(2)
   })

   it('is zero on an untouched product', () => {
      expect(orphanCount(definitions, [])).toBe(0)
   })
})

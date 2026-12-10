import type { AttributeDraft, OptionAxisDraft } from '@/lib/product-wizard'

/**
 * The pure half of the specs and variants steps.
 *
 * Everything here is a value-in/value-out edit of the wizard's draft: no
 * hooks, no JSX, no fetching. They live in `lib/` because the component file
 * that used them was 831 lines of interleaved state and markup, and the only
 * way to test «the edit that adds an axis value» was to render the whole step
 * and drive it with a mouse.
 */

export function structureKeyOf(axes: readonly OptionAxisDraft[]): string {
   return axes.map((axis) => axis.values.length).join('x')
}

export function applyDraftPatch(
   attributes: AttributeDraft[],
   definitionId: string,
   patch: Partial<AttributeDraft>
): AttributeDraft[] {
   const existing = attributes.find(
      (draft) => draft.definitionId === definitionId
   )
   const merged = { ...(existing ?? { definitionId }), ...patch }
   const cleaned: AttributeDraft = { definitionId }
   const text = merged.text?.trim()
   if (text) cleaned.text = merged.text
   if (typeof merged.number === 'number' && Number.isFinite(merged.number)) {
      cleaned.number = merged.number
   }
   if (typeof merged.boolean === 'boolean') cleaned.boolean = merged.boolean
   if (merged.date) cleaned.date = merged.date
   if (merged.optionIds && merged.optionIds.length > 0) {
      cleaned.optionIds = merged.optionIds
   }

   const hasValue =
      cleaned.text !== undefined ||
      cleaned.number !== undefined ||
      cleaned.boolean !== undefined ||
      cleaned.date !== undefined ||
      (cleaned.optionIds?.length ?? 0) > 0

   if (!hasValue) {
      return attributes.filter((draft) => draft.definitionId !== definitionId)
   }
   return existing
      ? attributes.map((draft) =>
           draft.definitionId === definitionId ? cleaned : draft
        )
      : [...attributes, cleaned]
}

export function withAxisTitle(
   axes: readonly OptionAxisDraft[],
   axisIndex: number,
   title: string
): OptionAxisDraft[] {
   return axes.map((axis, index) =>
      index === axisIndex ? { ...axis, title } : axis
   )
}

export function withoutAxis(
   axes: readonly OptionAxisDraft[],
   axisIndex: number
): OptionAxisDraft[] {
   return axes.filter((_, index) => index !== axisIndex)
}

export function withAxisValue(
   axes: readonly OptionAxisDraft[],
   axisIndex: number,
   valueIndex: number,
   value: string
): OptionAxisDraft[] {
   return axes.map((axis, index) => {
      if (index !== axisIndex) return axis
      return {
         ...axis,
         values: axis.values.map((entry, entryIndex) =>
            entryIndex === valueIndex ? { ...entry, value } : entry
         ),
      }
   })
}

export function withoutAxisValue(
   axes: readonly OptionAxisDraft[],
   axisIndex: number,
   valueIndex: number
): OptionAxisDraft[] {
   return axes.map((axis, index) => {
      if (index !== axisIndex) return axis
      return {
         ...axis,
         values: axis.values.filter(
            (_, entryIndex) => entryIndex !== valueIndex
         ),
      }
   })
}

export function withAddedAxisValue(
   axes: readonly OptionAxisDraft[],
   axisIndex: number
): OptionAxisDraft[] {
   return axes.map((axis, index) =>
      index === axisIndex
         ? { ...axis, values: [...axis.values, { value: '' }] }
         : axis
   )
}

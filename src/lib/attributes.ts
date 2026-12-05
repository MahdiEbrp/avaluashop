import { slugify } from '@/lib/slugify'
import type { TechSpecGroup } from '@/types/product'

/**
 * Pure catalog-attribute logic: key normalisation, value validation against
 * the attribute type, and the "required attributes" gate used before a
 * product may be published.
 *
 * Values live in `ProductAttributeValue` rows; the attribute `type` decides
 * which typed column carries the data:
 *
 * | type                       | column                                  |
 * |----------------------------|-----------------------------------------|
 * | TEXT                       | valueText                               |
 * | NUMBER                     | valueNumber                             |
 * | BOOLEAN                    | valueBoolean                            |
 * | DATE                       | valueDate                               |
 * | SINGLE_SELECT / COLOR      | optionId (one predefined option)        |
 * | MULTI_SELECT               | optionId (one row per selected option)  |
 */

export const ATTRIBUTE_TYPES = [
   'TEXT',
   'NUMBER',
   'BOOLEAN',
   'SINGLE_SELECT',
   'MULTI_SELECT',
   'COLOR',
   'DATE',
] as const

export type AttributeTypeName = (typeof ATTRIBUTE_TYPES)[number]

/** Types whose values come from `AttributeOption` rows. */
export const OPTION_BASED_TYPES: readonly AttributeTypeName[] = [
   'SINGLE_SELECT',
   'MULTI_SELECT',
   'COLOR',
]

export function isOptionBasedAttribute(
   type: AttributeTypeName
): boolean {
   return OPTION_BASED_TYPES.includes(type)
}

export function isAttributeType(value: unknown): value is AttributeTypeName {
   return (
      typeof value === 'string' &&
      (ATTRIBUTE_TYPES as readonly string[]).includes(value)
   )
}

/**
 * Derive a stable machine key from a human name («ظرفیت حافظه» → Persian
 * names have no ASCII slug, so fall back to `attribute-N`). Keys are unique
 * across the catalogue; `taken` holds the keys already in use.
 */
export function normalizeAttributeKey(
   name: string,
   taken: Iterable<string> = []
): string {
   const takenSet = new Set(taken)
   const base = slugify(name).replaceAll('-', '_')
   const asciiBase = base.replaceAll(/[^\p{L}\p{N}_]/gu, '')
   const candidate = asciiBase || 'attribute'
   if (!takenSet.has(candidate)) return candidate

   let suffix = 2
   while (takenSet.has(`${candidate}_${suffix}`)) suffix += 1
   return `${candidate}_${suffix}`
}

/* ------------------------------------------------------------------ *
 * Value normalisation
 * ------------------------------------------------------------------ */

/** Error codes thrown/reported when a value draft does not fit its type. */
export const attributeValueErrorCodes = [
   'UNKNOWN_DEFINITION',
   'TEXT_REQUIRED',
   'NUMBER_REQUIRED',
   'BOOLEAN_REQUIRED',
   'DATE_REQUIRED',
   'OPTION_REQUIRED',
   'OPTION_NOT_IN_DEFINITION',
   /* The same option submitted twice for one MULTI_SELECT attribute. Rejected
      rather than silently deduplicated: two rows for one option is a client
      bug, and the DB's unique index would turn it into an opaque 500. */
   'DUPLICATE_OPTION_SELECTION',
] as const

export type AttributeValueErrorCode =
   (typeof attributeValueErrorCodes)[number]

export class AttributeValueError extends Error {
   readonly code: AttributeValueErrorCode

   constructor(code: AttributeValueErrorCode) {
      super(code)
      this.code = code
      this.name = 'AttributeValueError'
   }
}

export interface AttributeDefinitionForValidation {
   id: string
   type: AttributeTypeName
   options: readonly { id: string }[]
}

/** One attribute value as it arrives from the wizard/API. */
export interface AttributeValueDraft {
   definitionId: string
   text?: string | null
   number?: number | string | null
   boolean?: boolean | null
   /** ISO date string. */
   date?: string | null
   optionIds?: (string | null)[] | null
}

/** One validated `ProductAttributeValue` row (MULTI_SELECT → many rows). */
export interface NormalizedAttributeValue {
   definitionId: string
   valueText: string | null
   valueNumber: number | null
   valueBoolean: boolean | null
   valueDate: Date | null
   optionId: string | null
}

const MAX_TEXT_LENGTH = 2000

/** Null / undefined / empty-or-whitespace string — "nothing was filled in". */
function isBlank(value: unknown): value is null | undefined | '' {
   return (
      value === null ||
      value === undefined ||
      (typeof value === 'string' && value.trim().length === 0)
   )
}

interface NormalizedRowBase {
   definitionId: string
   valueText: null
   valueNumber: null
   valueBoolean: null
   valueDate: null
   optionId: null
}

function rowBase(
   definition: AttributeDefinitionForValidation
): NormalizedRowBase {
   return {
      definitionId: definition.id,
      valueText: null,
      valueNumber: null,
      valueBoolean: null,
      valueDate: null,
      optionId: null,
   }
}

/**
 * Validate one draft against its definition and expand it into zero or more
 * storage rows. An entirely empty draft means "attribute not filled" and
 * yields `[]` — optional attributes simply have no row.
 *
 * Throws `AttributeValueError` when a filled draft contradicts the type.
 */
export function normalizeAttributeValue(
   draft: AttributeValueDraft,
   definition: AttributeDefinitionForValidation
): NormalizedAttributeValue[] {
   switch (definition.type) {
      case 'TEXT': {
         return normalizeText(draft, definition)
      }
      case 'NUMBER': {
         return normalizeNumber(draft, definition)
      }
      case 'BOOLEAN': {
         return normalizeBoolean(draft, definition)
      }
      case 'DATE': {
         return normalizeDate(draft, definition)
      }
      case 'SINGLE_SELECT':
      case 'COLOR': {
         return normalizeSingleOption(draft, definition)
      }
      case 'MULTI_SELECT': {
         return normalizeMultiOptions(draft, definition)
      }
      default: {
         /* Exhaustiveness guard — ATTRIBUTE_TYPES above lists every case. */
         throw new AttributeValueError('UNKNOWN_DEFINITION')
      }
   }
}

function normalizeText(
   draft: AttributeValueDraft,
   definition: AttributeDefinitionForValidation
): NormalizedAttributeValue[] {
   if (isBlank(draft.text)) return []
   const text = draft.text.trim()
   if (text.length > MAX_TEXT_LENGTH) return []
   return [{ ...rowBase(definition), valueText: text }]
}

function normalizeNumber(
   draft: AttributeValueDraft,
   definition: AttributeDefinitionForValidation
): NormalizedAttributeValue[] {
   if (isBlank(draft.number)) return []
   const parsed =
      typeof draft.number === 'number'
         ? draft.number
         : Number(draft.number.replace(',', '.'))
   if (!Number.isFinite(parsed)) {
      throw new AttributeValueError('NUMBER_REQUIRED')
   }
   return [{ ...rowBase(definition), valueNumber: parsed }]
}

function normalizeBoolean(
   draft: AttributeValueDraft,
   definition: AttributeDefinitionForValidation
): NormalizedAttributeValue[] {
   if (draft.boolean === null || draft.boolean === undefined) return []
   return [{ ...rowBase(definition), valueBoolean: draft.boolean }]
}

function normalizeDate(
   draft: AttributeValueDraft,
   definition: AttributeDefinitionForValidation
): NormalizedAttributeValue[] {
   if (isBlank(draft.date)) return []
   const date = new Date(draft.date)
   if (Number.isNaN(date.getTime())) {
      throw new AttributeValueError('DATE_REQUIRED')
   }
   return [{ ...rowBase(definition), valueDate: date }]
}

function normalizeSingleOption(
   draft: AttributeValueDraft,
   definition: AttributeDefinitionForValidation
): NormalizedAttributeValue[] {
   const optionId = draft.optionIds?.find((id) => !isBlank(id))
   if (isBlank(optionId)) return []
   return [
      {
         ...rowBase(definition),
         optionId: assertOptionBelongs(optionId, definition),
      },
   ]
}

function normalizeMultiOptions(
   draft: AttributeValueDraft,
   definition: AttributeDefinitionForValidation
): NormalizedAttributeValue[] {
   const ids = (draft.optionIds ?? []).filter(
      (id): id is string => !isBlank(id)
   )
   if (ids.length === 0) return []

   /* MULTI_SELECT stores one row per selected option, and the table is now
      unique on (productId, definitionId, optionId) — so `['red','red']` would
      insert the same option twice and hit the index as a 500. The duplicate is
      a mistake in the submitted form, not a state the store should keep, so it
      is reported as a validation error instead of quietly collapsing to one. */
   if (new Set(ids).size !== ids.length) {
      throw new AttributeValueError('DUPLICATE_OPTION_SELECTION')
   }

   return ids.map((id) => ({
      ...rowBase(definition),
      optionId: assertOptionBelongs(id, definition),
   }))
}

function assertOptionBelongs(
   optionId: string,
   definition: AttributeDefinitionForValidation
): string {
   if (!definition.options.some((option) => option.id === optionId)) {
      throw new AttributeValueError('OPTION_NOT_IN_DEFINITION')
   }
   return optionId
}

/* ------------------------------------------------------------------ *
 * Required-attribute gate (publish check)
 * ------------------------------------------------------------------ */

export interface RequiredAttributeLink {
   attributeId: string
   name: string
   /** Category-level flag OR definition-level flag. */
   isRequired: boolean
   isActive: boolean
}

/**
 * Names of the required attributes that have no value yet. `filledIds` holds
 * the definition ids that already have at least one value row.
 *
 * Used by the admin API before a product flips to PUBLISHED and by the wizard
 * review step to warn the admin.
 */
export function findMissingRequiredAttributes(
   links: readonly RequiredAttributeLink[],
   filledIds: ReadonlySet<string>
): string[] {
   const missing: string[] = []
   for (const link of links) {
      if (!link.isActive || !link.isRequired) continue
      if (filledIds.has(link.attributeId)) continue
      missing.push(link.name)
   }
   return missing
}

/* ------------------------------------------------------------------ *
 * Display formatting (locale-agnostic; labels are passed in)
 * ------------------------------------------------------------------ */

export interface AttributeValueRow {
   valueText: string | null
   valueNumber: number | null
   valueBoolean: boolean | null
   valueDate: Date | null
   option: { label: string } | null
}

export interface AttributeDisplayOptions {
   unit?: string | null
   /** e.g. ['بله', 'خیر'] — supplied by the caller's i18n layer. */
   booleanLabels?: readonly [string, string]
}

/**
 * Render a stored value as display text. Returns `null` when the row carries
 * nothing displayable, so callers can filter instead of showing "null".
 */
export function formatAttributeValue(
   row: AttributeValueRow,
   options: AttributeDisplayOptions = {}
): string | null {
   if (row.option?.label) return row.option.label
   if (row.valueText !== null && row.valueText !== '') return row.valueText
   if (row.valueNumber !== null && Number.isFinite(row.valueNumber)) {
      const unit = options.unit ? ` ${options.unit}` : ''
      return `${row.valueNumber}${unit}`
   }
   if (row.valueBoolean !== null) {
      const labels = options.booleanLabels ?? ['true', 'false']
      return row.valueBoolean ? labels[0] : labels[1]
   }
   if (row.valueDate instanceof Date && !Number.isNaN(row.valueDate.getTime())) {
      return row.valueDate.toISOString().slice(0, 10)
   }
   return null
}

/* ------------------------------------------------------------------ *
 * PDP specification table — attribute-driven spec groups
 * ------------------------------------------------------------------ */

/** One `ProductAttributeValue` row shaped for the spec table. */
export interface SpecAttributeRow extends AttributeValueRow {
   definition: {
      key: string
      name: string
      unit: string | null
      showOnProductPage: boolean
   }
}

/**
 * Group stored attribute values into «مشخصات فنی» table groups — one group
 * per attribute definition, in first-seen order. Rows whose definition hides
 * from the product page, or whose value formats to nothing (an empty TEXT
 * cell, for instance), are dropped; a group whose rows all drop disappears
 * too, so the table never renders an empty section.
 */
export function buildSpecGroups(
   rows: readonly SpecAttributeRow[],
   booleanLabels?: readonly [string, string]
): TechSpecGroup[] {
   const groups: TechSpecGroup[] = []
   const byKey = new Map<string, TechSpecGroup>()

   for (const row of rows) {
      const { definition } = row
      if (!definition.showOnProductPage) continue
      const value = formatAttributeValue(row, {
         unit: definition.unit,
         booleanLabels,
      })
      if (value === null) continue

      let group = byKey.get(definition.key)
      if (!group) {
         group = { title: definition.name, rows: [] }
         byKey.set(definition.key, group)
         groups.push(group)
      }
      group.rows.push({ label: definition.name, value })
   }

   return groups
}
/* ------------------------------------------------------------------ *
 * Wizard required-attribute gate — client mirror of the server check
 * ------------------------------------------------------------------ */

/** A wizard-fetched definition shaped for the required gate. */
export interface DefinitionRequirementRow {
   id: string
   name: string
   isRequired: boolean
   isActive: boolean
   categories: readonly { categoryId: string; isRequired: boolean }[]
}

/**
 * Names of definitions that are required — via the definition flag OR a link
 * to any of the selected categories — but have no filled value yet. Mirrors
 * `findMissingRequiredAttributes` on the server (same `link || definition`
 * rule) so the wizard can block a publish before the round trip. Deduplicated:
 * a definition linked to two selected categories is announced once.
 */
export function missingRequiredAttributeNames(
   definitions: readonly DefinitionRequirementRow[],
   categoryIds: readonly string[],
   filledDefinitionIds: ReadonlySet<string>
): string[] {
   const links: RequiredAttributeLink[] = []
   for (const definition of definitions) {
      const selected = definition.categories.filter((link) =>
         categoryIds.includes(link.categoryId)
      )
      if (selected.length === 0) continue
      links.push({
         attributeId: definition.id,
         name: definition.name,
         isRequired:
            definition.isRequired || selected.some((link) => link.isRequired),
         isActive: definition.isActive,
      })
   }
   return [...new Set(findMissingRequiredAttributes(links, filledDefinitionIds))]
}

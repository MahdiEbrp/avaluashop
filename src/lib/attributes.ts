import { toLatinDigits } from '@/lib/digits'
import { slugify } from '@/lib/slugify'
import type { TechSpecGroup, TechSpecRow } from '@/types/product'
import {
   type CategoryAttributeLink,
   type CategoryNode,
   type GlobalAttribute,
   resolveEffectiveAttributes,
} from '@/lib/effective-attributes'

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

/**
 * The decimal separators a Persian or Arabic keyboard actually produces.
 *
 * `٫` (U+066B, ARABIC DECIMAL SEPARATOR) is what the Persian decimal key emits
 * and is not `,`; `٬` (U+066C) is the thousands separator and is not `.`. A
 * plain `replace(',', '.')` left `۱۲٫۵` as `NaN`, so a number typed on a
 * Persian keyboard was silently rejected by a field that had no other way to
 * be filled in.
 */
const DECIMAL_SEPARATORS = /[٫,]/g
const THOUSANDS_SEPARATORS = /[٬\s]/g

function parseDecimal(input: string): number {
   /* Digits first, then separators: `toLatinDigits` only knows ۰-۹ and ٠-٩ and
      would leave `٫` untouched, so the order matters. */
   const normalized = toLatinDigits(input)
      .replaceAll(THOUSANDS_SEPARATORS, '')
      .replaceAll(DECIMAL_SEPARATORS, '.')

   /* One decimal point, at most. `12.5.3` would otherwise parse as `NaN` with
      no explanation of which character was wrong. */
   if ((normalized.match(/\./g) ?? []).length > 1) return Number.NaN

   return Number(normalized)
}

function normalizeNumber(
   draft: AttributeValueDraft,
   definition: AttributeDefinitionForValidation
): NormalizedAttributeValue[] {
   if (isBlank(draft.number)) return []
   const parsed =
      typeof draft.number === 'number'
         ? draft.number
         : parseDecimal(draft.number)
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

/**
 * The `ProductAttributeValue` rows of one product, grouped by definition.
 *
 * A MULTI_SELECT definition stores one row per selected option, so several
 * rows share a definition; they are collected here and joined into one value
 * rather than rendered as repeated labels.
 */
export interface SpecValueRow {
   valueText: string | null
   valueNumber: number | null
   valueBoolean: boolean | null
   valueDate: Date | null
   option: { label: string } | null
   definition: SpecDefinition
}

/** The definition fields the spec table reads. */
export interface SpecDefinition {
   key: string
   name: string
   unit: string | null
   type: string
   showOnProductPage: boolean
   isActive?: boolean
   /** The section this definition belongs to; `null` means «سایر مشخصات». */
   group?: { id: string; name: string; sortOrder: number } | null
}

/** Back-compat alias: the wizard's fetch shape and older callers use it. */
export type SpecAttributeRow = SpecValueRow

/** Title and ordering of the catch-all section for ungrouped attributes. */
export interface SpecGroupLabels {
   /** «سایر مشخصات» — the section ungrouped attributes land in. */
   other: string
   /** `['بله', 'خیر']`. */
   booleanLabels: readonly [string, string]
   /** Separator between MULTI_SELECT values; the Persian comma by default. */
   multiSeparator?: string
}

const DEFAULT_LABELS: SpecGroupLabels = {
   other: 'سایر مشخصات',
   booleanLabels: ['بله', 'خیر'],
   multiSeparator: '، ',
}

/**
 * Group a product's attribute values into the sections of «مشخصات فنی».
 *
 * Real sections come from `AttributeGroup`. Attributes without a group are
 * collected into a single «سایر مشخصات» section at the end, and that section
 * only exists when something actually lands in it — an empty heading is worse
 * than no heading.
 *
 * Two rules keep the table readable:
 *
 * - **A section is never one row whose label repeats its title.** When the
 *   old implementation grouped by `definition.key`, every attribute produced
 *   its own section, so «وزن» appeared as a heading and again as the only row.
 *   A group with exactly one definition therefore renders as a single bare row
 *   under «سایر مشخصات», not under its own heading.
 * - **Inactive definitions and hidden ones are dropped**, together with any
 *   section that empties out as a result.
 */
/** One definition's collected values, in first-seen order. */
interface DefinitionEntry {
   definition: SpecDefinition
   values: string[]
}

/**
 * Collapse the raw rows into one entry per definition.
 *
 * A MULTI_SELECT definition stores one row per selected option, so this is
 * where repeated labels become a single comma-joined value instead of a stack
 * of identical rows.
 */
function collectByDefinition(
   rows: readonly SpecValueRow[],
   labels: SpecGroupLabels
): Map<string, DefinitionEntry> {
   const byDefinition = new Map<string, DefinitionEntry>()

   for (const row of rows) {
      const { definition } = row
      if (!definition.showOnProductPage) continue
      if (definition.isActive === false) continue

      const value = formatAttributeValue(row, {
         unit: definition.unit,
         booleanLabels: labels.booleanLabels,
      })
      if (value === null) continue

      const existing = byDefinition.get(definition.key)
      if (existing) {
         /* MULTI_SELECT repeats the definition; anything else that repeats is
            a data error, and showing the first value is more honest than
            concatenating unrelated ones. */
         if (definition.type === 'MULTI_SELECT') existing.values.push(value)
         continue
      }
      byDefinition.set(definition.key, { definition, values: [value] })
   }

   return byDefinition
}

/** A section as it accumulates, before sorting and serialisation. */
interface PendingSection {
   title: string
   sortOrder: number
   rows: TechSpecRow[]
}

/**
 * Whether a section heading would only repeat its single row.
 *
 * An operator can name a group after the one attribute inside it, which
 * renders «وزن» as a heading above «وزن: ۲۵۰ گرم». The old implementation did
 * this for *every* attribute; here it can only happen by choice, and the row
 * survives without the redundant heading.
 */
function isSelfTitled(
   entry: DefinitionEntry,
   totalDefinitions: number
): boolean {
   const { group, name } = entry.definition
   return (
      group !== null &&
      group !== undefined &&
      totalDefinitions === 1 &&
      group.name.trim() === name.trim()
   )
}

/**
 * Group a product's attribute values into the sections of «مشخصات فنی».
 *
 * Real sections come from `AttributeGroup`. Attributes without a group are
 * collected into a single «سایر مشخصات» section at the end, and that section
 * only exists when something actually lands in it — an empty heading is worse
 * than no heading. Inactive and hidden definitions are dropped, together with
 * any section they empty out.
 */
export function buildSpecGroups(
   rows: readonly SpecValueRow[],
   labels: SpecGroupLabels | readonly [string, string] = DEFAULT_LABELS
): TechSpecGroup[] {
   /* The boolean labels used to be the second positional argument. Accepting
      the pair keeps every existing caller working while the object form adds
      the «سایر مشخصات» title. */
   const config: SpecGroupLabels = Array.isArray(labels)
      ? {
           other: DEFAULT_LABELS.other,
           booleanLabels: labels as readonly [string, string],
        }
      : (labels as SpecGroupLabels)
   const separator = config.multiSeparator ?? '، '

   const byDefinition = collectByDefinition(rows, config)

   const sections = new Map<string, PendingSection>()
   const ungrouped: TechSpecRow[] = []

   for (const entry of byDefinition.values()) {
      const row = {
         label: entry.definition.name,
         value: entry.values.join(separator),
      }
      const group = entry.definition.group

      if (!group || isSelfTitled(entry, byDefinition.size)) {
         ungrouped.push(row)
         continue
      }

      const existing = sections.get(group.id)
      if (existing) {
         existing.rows.push(row)
         continue
      }
      sections.set(group.id, {
         title: group.name,
         sortOrder: group.sortOrder,
         rows: [row],
      })
   }

   /* A section whose every attribute dropped out never received an entry
      above; the `rows.length` filter is the belt to that suspender. */
   const grouped = [...sections.values()]
      .toSorted((a, b) => a.sortOrder - b.sortOrder)
      .filter((section) => section.rows.length > 0)
      .map(({ title, rows: sectionRows }) => ({ title, rows: sectionRows }))

   if (ungrouped.length > 0) {
      grouped.push({ title: config.other, rows: ungrouped })
   }

   return grouped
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
 * Names of definitions that are required but have no filled value yet.
 *
 * The client mirror of `findMissingRequiredAttributes`, and it has to agree
 * with it exactly or the wizard will let a publish through that the server
 * then refuses. The shared part is `resolveEffectiveAttributes`: it already
 * knows that a root link reaches a leaf product, that a global attribute
 * applies everywhere, and that the nearest category wins on `isRequired`.
 * This function only adapts the wizard's row shape to that input, so there is
 * one implementation of the rule instead of two that drift.
 *
 * A definition marked required at the definition level counts as required
 * whether or not a category link says so.
 */
export function missingRequiredAttributeNames(
   definitions: readonly DefinitionRequirementRow[],
   categoryIds: readonly string[],
   filledDefinitionIds: ReadonlySet<string>,
   options: {
      /** Every category, so ancestors can be walked. */
      nodes?: readonly CategoryNode[]
      /** Ids that are global and therefore apply in every category. */
      globalIds?: readonly string[]
   } = {}
): string[] {
   const globalIds = new Set(options.globalIds)
   const nodes = options.nodes ?? []

   const links: CategoryAttributeLink[] = []
   const globals: GlobalAttribute[] = []

   for (const definition of definitions) {
      if (!definition.isActive) continue

      const isGlobal = globalIds.has(definition.id)

      if (isGlobal) {
         globals.push({
            id: definition.id,
            name: definition.name,
            key: definition.id,
            type: 'TEXT',
            unit: null,
            isActive: true,
            isGlobal: true,
            isFilterable: false,
            isRequired: definition.isRequired,
            showOnProductPage: true,
            groupId: null,
         })
      }

      for (const link of definition.categories) {
         links.push({
            categoryId: link.categoryId,
            attributeId: definition.id,
            isRequired: link.isRequired,
            sortOrder: 0,
            attribute: {
               id: definition.id,
               name: definition.name,
               key: definition.id,
               type: 'TEXT',
               unit: null,
               isActive: true,
               isGlobal,
               isFilterable: false,
               isRequired: definition.isRequired,
               showOnProductPage: true,
               groupId: null,
            },
         })
      }
   }

   /* With no category tree the resolver cannot walk up, and a missing
      ancestor would make the wizard *more* permissive than the server. It
      would also be more permissive than the direct links it used to check, so
      that case falls back to the same direct-link rule, computed straight
      from the rows. */
   if (nodes.length === 0) {
      const direct = findMissingRequiredAttributes(
         links
            .filter((link) => categoryIds.includes(link.categoryId))
            .map((link) => ({
               attributeId: link.attributeId,
               name: link.attribute.name,
               isRequired: link.isRequired || link.attribute.isRequired,
               isActive: true,
            })),
         filledDefinitionIds
      )

      return [...new Set(direct)]
   }

   return [
      ...new Set(
         resolveEffectiveAttributes(categoryIds, nodes, links, globals)
            .filter((attribute) => attribute.isRequired)
            .filter((attribute) => !filledDefinitionIds.has(attribute.id))
            .map((attribute) => attribute.name)
      ),
   ]
}

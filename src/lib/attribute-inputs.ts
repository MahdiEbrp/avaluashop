/**
 * Input behaviour for the attribute controls, as plain functions.
 *
 * Three of T6's six boxes are not about rendering: typing a Persian digit into
 * a number field, toggling a chip back off, and turning a Hijri-Shamsi date
 * into the ISO string the API stores. Each is a value transform, so each is
 * testable here instead of through a mouse.
 */

/* --------------------------------------------------------------------------
 * Numbers on a Persian keyboard
 * ----------------------------------------------------------------------- */

/** Digits from the Persian (۰–۹) and Arabic-Indic (٠–٩) layouts. */
const DIGIT_MAP: Record<string, string> = {
   '۰': '0',
   '۱': '1',
   '۲': '2',
   '۳': '3',
   '۴': '4',
   '۵': '5',
   '۶': '6',
   '۷': '7',
   '۸': '8',
   '۹': '9',
   '٠': '0',
   '١': '1',
   '٢': '2',
   '٣': '3',
   '٤': '4',
   '٥': '5',
   '٦': '6',
   '٧': '7',
   '٨': '8',
   '٩': '9',
   /* Separators and signs, same story: the keyboard produces these. */
   '٫': '.',
   '٬': ',',
   '−': '-',
}

/**
 * Rewrites Persian and Arabic digits (and separators) as ASCII.
 *
 * The admin types on a Persian layout, and `<input type="number">` silently
 * discards anything it does not recognise — typing «۱۲» left the field empty
 * and the cursor somewhere in the middle. Normalising before parsing is what
 * makes both layouts behave the same.
 */
export function toAsciiDigits(raw: string): string {
   let out = ''

   for (const character of raw) {
      out += DIGIT_MAP[character] ?? character
   }

   return out
}

/**
 * A number typed on either keyboard, or `undefined` when nothing usable is
 * there.
 *
 * `NaN` becomes `undefined` on purpose: `Number('')` is `0` and `Number('abc')`
 * is `NaN`, and neither is a value the admin meant to save. A lone separator
 * (`-` or `.`) is mid-typing, not a value.
 */
export function parseNumberInput(raw: string): number | undefined {
   const ascii = toAsciiDigits(raw).replaceAll(/[\s,]/g, '')

   if (ascii === '' || ['-', '.'].includes(ascii)) return undefined

   const value = Number(ascii)

   return Number.isFinite(value) ? value : undefined
}

/**
 * What a number field shows: the value in Persian digits with separators, or
 * an empty string.
 *
 * The control is rendered as text with `inputMode="decimal"` rather than as
 * `type="number"`, because a number box cannot hold «۱٬۲۰۰» at all.
 */
export function formatNumberInput(value?: number): string {
   if (value === undefined || Number.isNaN(value)) return ''

   return new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 20 }).format(
      value
   )
}

/* --------------------------------------------------------------------------
 * Jalali dates
 * ----------------------------------------------------------------------- */

/**
 * Gregorian `yyyy-mm-dd` → Jalali `{jy, jm, jd}`.
 *
 * `Intl` has the Persian calendar built in, leap years and all, so this asks
 * ICU instead of carrying a 33-year leap table. The `en-u-ca-persian-nu-latn`
 * locale is deliberate: it gives ASCII digits to parse rather than Persian
 * ones to un-map.
 */
const jalaliPartsFormatter = new Intl.DateTimeFormat(
   'en-u-ca-persian-nu-latn',
   { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' }
)

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/

export function toJalaliParts(
   iso: string
): { jy: number; jm: number; jd: number } | undefined {
   const match = ISO_DAY.exec(iso)

   if (!match) return undefined

   const [, year, month, day] = match
   const utc = Date.UTC(Number(year), Number(month) - 1, Number(day))

   /* Reject 2026-02-31, which `Date.UTC` would happily roll to March. */
   const check = new Date(utc)

   if (check.getUTCMonth() + 1 !== Number(month)) return undefined

   const parts = jalaliPartsFormatter.formatToParts(utc)
   const value = (type: 'year' | 'month' | 'day') =>
      Number(parts.find((part) => part.type === type)?.value)

   return { jy: value('year'), jm: value('month'), jd: value('day') }
}

/**
 * Jalali year/month/day → the `yyyy-mm-dd` string the API stores.
 *
 * Searches for the Gregorian day whose Persian rendering is the requested
 * triple. A scan is exact rather than clever: it is bounded to ~370 days per
 * picker change, and the alternative is re-deriving the leap cycle ICU already
 * knows.
 */
export function fromJalaliParts(
   jy: number,
   jm: number,
   jd: number
): string | undefined {
   if (!Number.isInteger(jy) || !Number.isInteger(jm) || !Number.isInteger(jd)) {
      return undefined
   }

   if (jm < 1 || jm > 12 || jd < 1 || jd > 31) return undefined

   /* 1 Farvardin falls on 20/21 March, so start the scan on 1 March and give
      it a full Persian year plus slack (365 + 31 Esfand + 4). A scan anchored
      to 1 January would stop before Esfand ends. */
   const start = Date.UTC(jy + 621, 2, 1)

   for (let offset = 0; offset < 400; offset += 1) {
      const candidate = start + offset * 86_400_000
      const parts = toJalaliParts(new Date(candidate).toISOString().slice(0, 10))

      if (parts?.jy === jy && parts.jm === jm && parts.jd === jd) {
         return new Date(candidate).toISOString().slice(0, 10)
      }
   }

   /* 30 Esfand in a non-leap year, or 31 in any month: no such day. */
   return undefined
}

/**
 * How the date is shown on the field: «۱۳ آذر ۱۴۰۵».
 *
 * `Intl` supplies the month names *and* the Persian digits, which is what the
 * rest of the panel shows. Noon UTC so no timezone can roll the day over.
 */
const jalaliDisplayFormatter = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
   day: 'numeric',
   month: 'long',
   year: 'numeric',
   timeZone: 'UTC',
})

export function formatJalaliDate(iso?: string): string {
   if (!iso) return ''

   const parts = toJalaliParts(iso)

   if (!parts) return ''

   const roundTrip = fromJalaliParts(parts.jy, parts.jm, parts.jd)

   /* `parts` came out of a real ISO day, so the same day always converts
      back; the guard states the invariant rather than a reachable case. */
   /* v8 ignore next */
   if (!roundTrip) return ''

   return jalaliDisplayFormatter.format(new Date(`${roundTrip}T12:00:00Z`))
}

/** The Jalali year and month for a given ISO day, for the picker's headers. */
export function jalaliYearsAround(iso?: string, radius = 5) {
   const parts = iso === undefined ? undefined : toJalaliParts(iso)
   const centre = parts?.jy ?? toJalaliParts(new Date().toISOString().slice(0, 10))?.jy

   /* Today always has a Jalali year, so the `??` above always yields one;
      the guard makes the return type a list without holes. */
   /* v8 ignore next */
   if (centre === undefined) return []

   return Array.from({ length: radius * 2 + 1 }, (_, index) => centre - radius + index)
}

/* --------------------------------------------------------------------------
 * Toggling a chip off
 * ----------------------------------------------------------------------- */

/**
 * The next `optionIds` when a single-choice chip is pressed.
 *
 * Pressing the selected chip clears it. Before this, a single-select could be
 * set but never unset — the only way out was choosing another option — so a
 * product kept claiming «رنگ: مشکی» after the admin decided colour did not
 * apply, and the attribute still counted as filled toward the completeness
 * check on the step.
 */
export function toggleSingleOption(
   current: string[] | undefined,
   optionId: string
): string[] {
   return current?.[0] === optionId ? [] : [optionId]
}

/**
 * The tri-state boolean after a press: yes → no → unset → yes.
 *
 * Two buttons cannot express three states by themselves, so *unset* is
 * reaching for the same button twice: the second press on «بله» clears the
 * answer rather than doing nothing, which is what made «بدون پاسخ» a state the
 * admin could enter but never leave.
 */
export function cycleBoolean(
   current: boolean | undefined,
   pressed: boolean
): boolean | undefined {
   return current === pressed ? undefined : pressed
}

/**
 * The shape the tally reads. Narrower than `AttributeDraft` so tests can pass
 * literals, but `definitionId` is optional here because the drafts list is
 * keyed by it and the caller already looked the value up.
 */
export interface FilledCheckable {
   definitionId?: string
   text?: string
   number?: number
   boolean?: boolean
   date?: string
   optionIds?: string[]
}

/** Whether a definition's value counts as filled, for the step's tally. */
export function isDraftFilled(draft?: FilledCheckable): boolean {
   if (!draft) return false

   if (draft.text !== undefined) return draft.text.trim().length > 0
   if (draft.number !== undefined) return Number.isFinite(draft.number)
   if (draft.boolean !== undefined) return true
   if (draft.date !== undefined) return draft.date.length > 0

   return (draft.optionIds?.length ?? 0) > 0
}

/** «۳ از ۸» — how many required attributes already have an answer. */
export function requiredProgress(
   definitions: { id: string; isRequired: boolean }[],
   drafts: FilledCheckable[]
): { filled: number; total: number } {
   const byId = new Map(
      drafts
         .filter((draft) => draft.definitionId !== undefined)
         .map((draft) => [draft.definitionId, draft])
   )
   const required = definitions.filter((definition) => definition.isRequired)

   return {
      total: required.length,
      filled: required.filter((definition) =>
         isDraftFilled(byId.get(definition.id))
      ).length,
   }
}

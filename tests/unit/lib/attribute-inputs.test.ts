import {
   cycleBoolean,
   formatJalaliDate,
   formatNumberInput,
   fromJalaliParts,
   isDraftFilled,
   jalaliYearsAround,
   parseNumberInput,
   requiredProgress,
   toAsciiDigits,
   toJalaliParts,
   toggleSingleOption,
} from '@/lib/attribute-inputs'

describe('toAsciiDigits', () => {
   it('maps Persian digits', () => {
      expect(toAsciiDigits('۰۱۲۳۴۵۶۷۸۹')).toBe('0123456789')
   })

   it('maps Arabic-Indic digits', () => {
      /* An Egyptian or Iraqi keyboard produces these, not the Persian ones. */
      expect(toAsciiDigits('٠١٢٣٤٥٦٧٨٩')).toBe('0123456789')
   })

   it('leaves Latin text and digits alone', () => {
      expect(toAsciiDigits('SKU-12')).toBe('SKU-12')
   })

   it('maps the Persian decimal separator and minus sign', () => {
      expect(toAsciiDigits('۱٫۵')).toBe('1.5')
      expect(toAsciiDigits('−۳')).toBe('-3')
   })
})

describe('parseNumberInput', () => {
   it('reads a number typed in Persian', () => {
      expect(parseNumberInput('۱۲') ).toBe(12)
   })

   it('reads a Persian decimal', () => {
      expect(parseNumberInput('۲٫۵')).toBe(2.5)
   })

   it('accepts ASCII just the same', () => {
      expect(parseNumberInput('1200')).toBe(1200)
   })

   it('ignores thousands separators', () => {
      expect(parseNumberInput('۱٬۲۰۰')).toBe(1200)
      expect(parseNumberInput('1,200')).toBe(1200)
   })

   it('reads an empty field as «no value», not zero', () => {
      /* `Number('')` is 0 — saving a blank weight as 0 kg is a lie. */
      expect(parseNumberInput('')).toBeUndefined()
   })

   it('reads half-typed input as no value yet', () => {
      expect(parseNumberInput('-')).toBeUndefined()
      expect(parseNumberInput('٫')).toBeUndefined()
   })

   it('reads a non-number as no value', () => {
      expect(parseNumberInput('abc')).toBeUndefined()
   })

   it('keeps a negative number', () => {
      expect(parseNumberInput('−۱۲')).toBe(-12)
   })
})

describe('formatNumberInput', () => {
   it('shows the value in Persian digits with separators', () => {
      expect(formatNumberInput(1200)).toBe('۱٬۲۰۰')
   })

   it('shows nothing for an absent value', () => {
      expect(formatNumberInput()).toBe('')
   })

   it('shows nothing for NaN rather than «NaN»', () => {
      expect(formatNumberInput(Number.NaN)).toBe('')
   })
})

describe('Jalali conversion', () => {
   it('converts a known Gregorian day', () => {
      /* 4 December 2026 is 13 Azar 1405. */
      expect(toJalaliParts('2026-12-04')).toEqual({ jy: 1405, jm: 9, jd: 13 })
   })

   it('converts back to the same day', () => {
      expect(fromJalaliParts(1405, 9, 13)).toBe('2026-12-04')
   })

   it('round-trips every day of a year', () => {
      /* The scan-based inverse is exact only if the forward map is stable — so
         say so over 365 consecutive days rather than one. */
      const start = Date.UTC(2025, 0, 1)

      for (let offset = 0; offset < 365; offset += 1) {
         const iso = new Date(start + offset * 86_400_000)
            .toISOString()
            .slice(0, 10)
         const parts = toJalaliParts(iso)

         expect(parts).toBeDefined()

         if (parts === undefined) throw new Error(`no Jalali day for ${iso}`)
         expect(fromJalaliParts(parts.jy, parts.jm, parts.jd)).toBe(iso)
      }
   })

   it('knows 30 Esfand exists in a leap year', () => {
      /* 1403 is a leap year: 30 Esfand is 20 March 2025. */
      expect(fromJalaliParts(1403, 12, 30)).toBe('2025-03-20')
      expect(toJalaliParts('2025-03-20')).toEqual({ jy: 1403, jm: 12, jd: 30 })
   })

   it('refuses 30 Esfand in a common year', () => {
      /* 1402 is not leap — 29 Esfand is its last day. */
      expect(fromJalaliParts(1402, 12, 30)).toBeUndefined()
      expect(fromJalaliParts(1402, 12, 29)).toBe('2024-03-19')
   })

   it('refuses a day no month has', () => {
      expect(fromJalaliParts(1405, 7, 31)).toBeUndefined()
      expect(fromJalaliParts(1405, 13, 1)).toBeUndefined()
      expect(fromJalaliParts(1405, 0, 1)).toBeUndefined()
      expect(fromJalaliParts(1405, 1, 0)).toBeUndefined()
   })

   it('refuses a fraction of a day', () => {
      expect(fromJalaliParts(1405, 1, 1.5)).toBeUndefined()
   })

   it('refuses a malformed ISO string', () => {
      expect(toJalaliParts('4/12/2026')).toBeUndefined()
      expect(toJalaliParts('')).toBeUndefined()
   })

   it('refuses a day the Gregorian calendar does not have', () => {
      /* `Date.UTC(2026, 1, 31)` rolls forward to 3 March. */
      expect(toJalaliParts('2026-02-31')).toBeUndefined()
   })
})

describe('formatJalaliDate', () => {
   it('shows the long Persian date', () => {
      expect(formatJalaliDate('2026-12-04')).toBe('۱۳ آذر ۱۴۰۵')
   })

   it('shows nothing when there is no date', () => {
      expect(formatJalaliDate()).toBe('')
   })

   it('shows nothing for a value that is not a date', () => {
      expect(formatJalaliDate('not-a-date')).toBe('')
   })

   it('refuses a day the month does not have', () => {
      /* 31 Azar does not exist; `Date.UTC` would roll it into Dey, so the
         guard on the round-trip keeps the field blank instead. */
      expect(formatJalaliDate('2026-11-31')).toBe('')
   })
})

describe('jalaliYearsAround', () => {
   it('centres the picker on the stored year', () => {
      const years = jalaliYearsAround('2026-12-04', 1)

      expect(years).toEqual([1404, 1405, 1406])
   })

   it('falls back to today for a date it cannot read', () => {
      /* A corrupt stored value must still leave the admin a usable picker;
         the field itself stays blank (see `formatJalaliDate`). */
      expect(jalaliYearsAround('not-a-date', 1)).toHaveLength(3)
   })

   it('falls back to today for an empty field', () => {
      /* Whatever year it is, the list has to contain it. */
      const years = jalaliYearsAround(undefined, 1)

      expect(years).toHaveLength(3)
      expect(years[1]).toBeGreaterThan(1390)
   })
})

describe('toggleSingleOption', () => {
   it('selects an option', () => {
      expect(toggleSingleOption([], 'black')).toEqual(['black'])
   })

   it('switches to another option', () => {
      expect(toggleSingleOption(['black'], 'white')).toEqual(['white'])
   })

   it('clears the selection when the same chip is pressed again', () => {
      /* The bug this exists for: a single-select that could be set but never
         unset. */
      expect(toggleSingleOption(['black'], 'black')).toEqual([])
   })

   it('clears an unset draft without inventing a value', () => {
      expect(toggleSingleOption(undefined, 'black')).toEqual(['black'])
   })
})

describe('cycleBoolean', () => {
   it('sets yes from nothing', () => {
      expect(cycleBoolean(undefined, true)).toBe(true)
   })

   it('sets no from nothing', () => {
      expect(cycleBoolean(undefined, false)).toBe(false)
   })

   it('switches yes to no', () => {
      expect(cycleBoolean(true, false)).toBe(false)
   })

   it('clears the answer when the same button is pressed twice', () => {
      /* «بله» → «بدون پاسخ»: the third state two buttons cannot otherwise
         express. */
      expect(cycleBoolean(true, true)).toBeUndefined()
      expect(cycleBoolean(false, false)).toBeUndefined()
   })
})

describe('isDraftFilled', () => {
   it('counts a real text value', () => {
      expect(isDraftFilled({ text: 'ABS' })).toBe(true)
   })

   it('does not count whitespace', () => {
      expect(isDraftFilled({ text: ' '.repeat(3) })).toBe(false)
   })

   it('counts zero, which is a real number', () => {
      expect(isDraftFilled({ number: 0 })).toBe(true)
   })

   it('counts «no» as an answer', () => {
      /* The product not having a feature is an answer, unlike not having been
         asked. */
      expect(isDraftFilled({ boolean: false })).toBe(true)
   })

   it('counts a date', () => {
      expect(isDraftFilled({ date: '2026-12-04' })).toBe(true)
   })

   it('does not count an empty date', () => {
      expect(isDraftFilled({ date: '' })).toBe(false)
   })

   it('counts a chosen option', () => {
      expect(isDraftFilled({ optionIds: ['a'] })).toBe(true)
   })

   it('does not count a draft that has no option list yet', () => {
      /* Every field is absent: the shape a draft has before the first tap. */
      expect(isDraftFilled({})).toBe(false)
   })

   it('does not count an empty selection', () => {
      expect(isDraftFilled({ optionIds: [] })).toBe(false)
   })

   it('does not count a missing draft', () => {
      expect(isDraftFilled()).toBe(false)
   })
})

describe('requiredProgress', () => {
   const definitions = [
      { id: 'a', isRequired: true },
      { id: 'b', isRequired: true },
      { id: 'c', isRequired: false },
   ]

   it('counts only the required definitions', () => {
      expect(requiredProgress(definitions, [])).toEqual({
         filled: 0,
         total: 2,
      })
   })

   it('counts the required ones that are filled', () => {
      expect(
         requiredProgress(definitions, [{ definitionId: 'a', text: 'x' }])
      ).toEqual({ filled: 1, total: 2 })
   })

   it('ignores an optional definition that is filled', () => {
      expect(
         requiredProgress(definitions, [{ definitionId: 'c', text: 'x' }])
      ).toEqual({ filled: 0, total: 2 })
   })

   it('ignores a draft for a definition no longer in scope', () => {
      /* Changing category drops a definition; its draft lingers in the form. */
      expect(
         requiredProgress(definitions, [{ definitionId: 'gone', text: 'x' }])
      ).toEqual({ filled: 0, total: 2 })
   })
})

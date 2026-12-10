'use client'

import {
   formatJalaliDate,
   fromJalaliParts,
   jalaliYearsAround,
   toJalaliParts,
} from '@/lib/attribute-inputs'
import { useTranslations } from 'next-intl'
import { useState } from 'react'

/** Month names, in order, as the picker lists them. */
const MONTH_KEYS = [
   'far',
   'ord',
   'kho',
   'tir',
   'mor',
   'sha',
   'meh',
   'aba',
   'aza',
   'dey',
   'bah',
   'esf',
] as const

interface JalaliDateFieldProps {
   /** The stored `yyyy-mm-dd`, Gregorian. */
   value: string | undefined
   disabled: boolean
   /**
    * Receives the Gregorian ISO day, which is what the API holds. Called with
    * no argument to clear — the field has no separate clear callback.
    */
   onChange: (iso?: string) => void
   label: string
}

interface PartialDate {
   jy?: number
   jm?: number
   jd?: number
}

/**
 * A date stored as ISO and shown as a Hijri-Shamsi date.
 *
 * `<input type="date">` shows the Gregorian calendar, which on a Persian admin
 * panel means the operator reads 1405-09-13 off the product page and then has
 * to compute December in their head to find it again. This keeps the
 * conversion in one place (`@/lib/attribute-inputs`) and shows the long form
 * above three selects.
 *
 * Three native selects rather than a calendar popover: keyboard-navigable and
 * screen-reader-labelled for free, and a year grid is not worth a dependency
 * for one field.
 */
export function JalaliDateField({
   value,
   disabled,
   onChange,
   label,
}: Readonly<JalaliDateFieldProps>) {
   const t = useTranslations('adminProducts')

   /**
    * The three boxes hold a partial date while it is being assembled.
    *
    * Without this, choosing a year on an empty field went nowhere: the field
    * was controlled by the *committed* ISO value, which cannot exist until all
    * three parts are set — so the year select snapped back to empty on the
    * next render and the date was impossible to enter.
    */
   const [pending, setPending] = useState<PartialDate>({})

   const stored = value === undefined ? undefined : toJalaliParts(value)
   const shown: PartialDate = { ...stored, ...pending }
   const years = jalaliYearsAround(value, 6)

   const pick = (patch: PartialDate) => {
      const next = { ...shown, ...patch }

      setPending(next)

      /* All three are required before a day exists; until then the boxes just
         keep what was picked. */
      if (next.jy === undefined) return
      if (next.jm === undefined) return
      if (next.jd === undefined) return

      const iso = fromJalaliParts(next.jy, next.jm, next.jd)

      /* A day that month does not have (31 Mehr) never commits; the boxes stay
         where the admin put them rather than snapping to a different date than
         the one they meant. */
      if (iso !== undefined) {
         onChange(iso)
         /* The committed value now drives the boxes; keeping `pending` would
            shadow it and let the two drift apart. */
         setPending({})
      }
   }

   /* First six months have 31 days, the next five 30, Esfand 29 or 30. Asking
      `fromJalaliParts` for day 30 of Esfand is the exact test and costs one
      lookup, not 31. */
   const maxDay = (() => {
      if (shown.jy === undefined || shown.jm === undefined) return 31
      if (shown.jm <= 6) return 31
      if (![12].includes(shown.jm)) return 30

      return fromJalaliParts(shown.jy, 12, 30) === undefined ? 29 : 30
   })()

   /* A day that no longer exists after switching month is dropped rather than
      left selected-but-invalid. */
   const day = shown.jd !== undefined && shown.jd > maxDay ? undefined : shown.jd

   const selectClass =
      'h-8 rounded-md border border-border bg-card px-1.5 text-xs tabular-nums'

   return (
      <div className="flex flex-col gap-1.5">
         <span className="text-xs text-muted-foreground">
            {/* What the API will actually receive, so there is no surprise
                after saving. */}
            {value === undefined
               ? t('dateEmpty')
               : `${formatJalaliDate(value)} · ${value}`}
         </span>

         <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label={label}
         >
            <select
               aria-label={t('dateYear')}
               disabled={disabled}
               className={selectClass}
               value={shown.jy ?? ''}
               onChange={(event) => {
                  pick({ jy: Number(event.target.value) })
               }}
            >
               <option value="" disabled>
                  {t('dateYear')}
               </option>
               {years.map((year) => (
                  <option key={year} value={year}>
                     {new Intl.NumberFormat('fa-IR').format(year)}
                  </option>
               ))}
            </select>

            <select
               aria-label={t('dateMonth')}
               disabled={disabled}
               className={selectClass}
               value={shown.jm ?? ''}
               onChange={(event) => {
                  pick({ jm: Number(event.target.value) })
               }}
            >
               <option value="" disabled>
                  {t('dateMonth')}
               </option>
               {MONTH_KEYS.map((key, index) => (
                  <option key={key} value={index + 1}>
                     {t(`dateMonth_${key}`)}
                  </option>
               ))}
            </select>

            <select
               aria-label={t('dateDay')}
               disabled={disabled}
               className={`${selectClass} w-14`}
               value={day ?? ''}
               onChange={(event) => {
                  pick({ jd: Number(event.target.value) })
               }}
            >
               <option value="" disabled>
                  {t('dateDay')}
               </option>
               {Array.from({ length: maxDay }, (_, index) => index + 1).map(
                  (value) => (
                     <option key={value} value={value}>
                        {new Intl.NumberFormat('fa-IR').format(value)}
                     </option>
                  )
               )}
            </select>

            {value === undefined ? null : (
               <button
                  type="button"
                  disabled={disabled}
                  className="rounded-md border border-border px-2 py-1 text-xs text-muted-foreground transition hover:text-foreground"
                  onClick={() => {
                     setPending({})
                     onChange()
                  }}
               >
                  {t('dateClear')}
               </button>
            )}
         </div>
      </div>
   )
}

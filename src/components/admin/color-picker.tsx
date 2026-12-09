'use client'

import { Input } from '@/components/admin/ui/input'
import { COLOR_PALETTE, isDarkColor, normalizeHex } from '@/lib/color-palette'
import { cn } from '@/lib/utils'
import { Check } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { type CSSProperties, useId, useState } from 'react'

interface ColorPickerProps {
   /** The chosen colour as `#rrggbb`, or `''` when nothing is chosen yet. */
   value: string
   onChange: (hex: string) => void
   disabled?: boolean
   /**
    * Called when a palette swatch is picked. The caller may use it to fill the
    * option's label with the colour's name — that is why the name travels with
    * the hex. Not called for the free-form input.
    */
   onPickName?: (name: string) => void
}

/**
 * The colour field for a colour attribute option: a palette of named colours
 * plus an escape hatch for anything else.
 *
 * A native `<input type="color">` on its own was not enough. It cannot be
 * labelled per-swatch, its picker is a browser modal that closes on the first
 * click, and on a phone it takes over the screen — none of which works for a
 * row of options being filled in one after another.
 */
export function ColorPicker({
   value,
   onChange,
   disabled = false,
   onPickName,
}: Readonly<ColorPickerProps>) {
   const t = useTranslations('adminProducts')
   const hexInputId = useId()
   const selected = normalizeHex(value)
   /* The hex field keeps its own draft while the user types. Driving it
      straight from `value` made every keystroke a complete value — typing
      `7C3AED` reported `#7`, then `#7C`, and each report re-rendered the field
      back to the two characters the parent had accepted, so the third key
      could never land. */
   const [draft, setDraft] = useState<string | null>(null)
   const shown = draft ?? value

   return (
      <div className="space-y-2 rounded-sm border border-border p-2">
         <div
            role="group"
            aria-label={t('colorPaletteLabel')}
            className="grid grid-cols-8 gap-1.5"
         >
            {COLOR_PALETTE.map((color) => {
               const isSelected = selected === color.hex
               return (
                  <button
                     key={color.hex}
                     type="button"
                     /* The name, not just the hex: a screen reader cannot see
                        that #DC2626 is red. */
                     aria-label={color.name}
                     aria-pressed={isSelected}
                     disabled={disabled}
                     title={color.name}
                     onClick={() => {
                        onChange(color.hex)
                        onPickName?.(color.name)
                     }}
                     className={cn(
                        'bg-(--swatch) grid aspect-square w-full max-w-7 place-items-center justify-self-center rounded-full border transition',
                        isSelected
                           ? 'border-digikala ring-2 ring-digikala ring-offset-1'
                           : 'border-border hover:border-digikala/60',
                        disabled && 'cursor-not-allowed opacity-50'
                     )}
                     /* The colour is data, not a style choice — it travels
                        through a custom property so no literal colour lands in
                        the class list. */
                     style={
                        {
                           '--swatch': color.hex,
                        } as CSSProperties
                     }
                  >
                     {isSelected ? (
                        <Check
                           aria-hidden="true"
                           className={cn(
                              'size-3.5',
                              /* Black-on-black is invisible; the check has to
                                 flip to white for dark swatches. */
                              isDarkColor(color.hex)
                                 ? 'text-white'
                                 : 'text-black'
                           )}
                        />
                     ) : null}
                  </button>
               )
            })}
         </div>

         <div className="flex items-center gap-2">
            <label
               className="text-muted-foreground text-xs"
               htmlFor={hexInputId}
            >
               {t('colorCustomLabel')}
            </label>
            <span
               aria-hidden="true"
               className="bg-(--swatch) size-6 shrink-0 rounded-full border border-border"
               style={
                  {
                     '--swatch': selected ?? 'transparent',
                  } as CSSProperties
               }
            />
            <Input
               id={hexInputId}
               dir="ltr"
               value={shown}
               disabled={disabled}
               placeholder="#RRGGBB"
               maxLength={7}
               className="h-8 w-28 font-mono text-xs"
               onChange={(event) => {
                  /* Accept a bare `rrggbb` too — pasting from a design tool
                     usually drops the `#`. */
                  const raw = event.target.value
                  if (raw === '') {
                     setDraft('')
                     onChange('')
                     return
                  }
                  const prefixed = raw.startsWith('#') ? raw : `#${raw}`
                  if (!/^#[0-9a-fA-F]{0,6}$/.test(prefixed)) return
                  const next = prefixed.toUpperCase()
                  setDraft(next)
                  /* Only a finished colour is reported upward, so a half-typed
                     `#7C3` never reaches the form. Clearing the field does
                     clear the choice, though. */
                  const complete = normalizeHex(next)
                  if (complete) onChange(complete)
               }}
               onBlur={() => {
                  /* Leaving the field with a partial value drops the draft and
                     shows whatever the parent actually holds. */
                  setDraft(null)
               }}
            />
            <input
               type="color"
               aria-label={t('colorNativeLabel')}
               disabled={disabled}
               value={selected ?? '#000000'}
               onChange={(event) => {
                  onChange(event.target.value.toUpperCase())
               }}
               className="h-8 w-10 shrink-0 cursor-pointer rounded-sm border border-border bg-transparent p-0.5"
            />
         </div>
      </div>
   )
}

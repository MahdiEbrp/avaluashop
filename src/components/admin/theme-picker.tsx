'use client'

import { cn } from '@/lib/utils'
import { Monitor, Moon, Sun } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useTheme } from 'next-themes'
import * as React from 'react'

const OPTIONS = [
   { key: 'themeLight', value: 'light', Icon: Sun },
   { key: 'themeDark', value: 'dark', Icon: Moon },
   { key: 'themeSystem', value: 'system', Icon: Monitor },
] as const

/**
 * The three-way theme picker: روشن / تیره / سیستم.
 *
 * Extracted from the sidebar's account menu because the mobile drawer needs the
 * same control, and a second copy would have drifted — the sidebar's version
 * already had to be fixed once for comparing against `resolvedTheme` instead of
 * `theme`, and a duplicate would have carried the same latent bug.
 */
export function ThemePicker({ className }: Readonly<{ className?: string }>) {
   const t = useTranslations('adminNav')
   const { theme, setTheme } = useTheme()

   return (
      <div
         role="group"
         aria-label={t('theme')}
         className={cn('grid grid-cols-3 gap-1 px-1 pb-1', className)}
      >
         {OPTIONS.map(({ key, value, Icon }) => (
            <button
               key={value}
               type="button"
               role="menuitemradio"
               /* `theme`, not `resolvedTheme`: the latter is only ever 'light'
                  or 'dark', so choosing «سیستم» left every option unchecked and
                  the menu appeared to have no selection at all. */
               aria-checked={theme === value}
               onClick={() => {
                  setTheme(value)
               }}
               /* `min-w-0` lets the label truncate instead of forcing the column
                  wider than its third. */
               className={cn(
                  'flex min-w-0 flex-col items-center gap-1.5 rounded-sm px-1 py-2 text-xs transition-colors',
                  theme === value
                     ? 'bg-accent text-accent-foreground font-semibold'
                     : 'hover:bg-secondary text-muted-foreground'
               )}
            >
               <Icon className="size-4 shrink-0" aria-hidden />
               <span className="w-full truncate text-center">{t(key)}</span>
            </button>
         ))}
      </div>
   )
}

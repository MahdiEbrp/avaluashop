'use client'

import { Button } from '@/components/admin/ui/button'
import { MoonIcon, SunIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useTheme } from 'next-themes'
import * as React from 'react'

export function ThemeToggle() {
   const t = useTranslations('adminNav')
   const { resolvedTheme, setTheme } = useTheme()

   return (
      <Button
         variant="outline"
         size="icon"
         aria-label={t('toggleThemeAria')}
         onClick={() => {
            setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')
         }}
      >
         {resolvedTheme === 'dark' ? (
            <SunIcon className="h-4" />
         ) : (
            <MoonIcon className="h-4" />
         )}
      </Button>
   )
}

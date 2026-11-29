'use client'

import { Button } from '@/components/admin/ui/button'
import { LogOutIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'

async function logOut() {
   try {
      const response = await fetch('/api/admin/auth/logout', {
         method: 'POST',
         headers: { 'Content-Type': 'application/json' },
         body: '{}',
         cache: 'no-store',
      })

      if (response.status === 200) globalThis.location.reload()
   } catch (error) {
      console.error({ error })
   }
}

export function LogoutButton() {
   const t = useTranslations('adminNav')

   return (
      <Button
         variant="outline"
         size="icon"
         aria-label={t('logoutAria')}
         onClick={() => void logOut()}
      >
         <LogOutIcon className="h-4" />
      </Button>
   )
}
